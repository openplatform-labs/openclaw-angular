import { ErrorCodes, isGatewayProtocolResponseError } from "@openclaw/gateway-client/browser";
import { afterNextRender, computed, DestroyRef, inject, Injector, signal } from "@angular/core";
import type { ChannelsPairingListResult, ChannelsPairingRequest } from "@ui/api/types.ts";
import { openAgentMainChat, openDefaultAgentMainChat } from "@ui/app/agent-main-chat.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorAdminAccess, hasOperatorPairingAccess } from "@ui/app/operator-access.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import {
  createChannelCapability,
  resolveChannelConfigValue,
  resolveChannelPairingAuthSignature,
  type ChannelConfigEdit,
} from "@ui/lib/channels/index.ts";
import {
  currentConfigConnectionEpoch,
  isCurrentConfigConnection,
  resolveEditableSnapshotConfig,
} from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { GatewayPageBinding, type GatewayPageChange } from "@ui/lib/gateway-page-binding.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { projectChannels, projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { projectMutableSource, projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { resolveScrollBehavior } from "@ui/lib/scroll-behavior.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  buildChannelConfigPatch,
  dropConflictingChannelConfigEdits,
  editChannelField,
  findChannelConfigConflicts,
  keptChannelEdits,
  rebaseChannelConfigEdits,
} from "@ui/pages/channels/channel-config-draft.ts";
import { createChannelConfigNavigation } from "@ui/pages/channels/channel-config-navigation.ts";
import { linkedChannel } from "@ui/pages/channels/channel-link.ts";
import {
  formatPairingApprovalNotice,
  pairingLinkLabel,
  projectPairingPeople,
  readPairingLinkTargets,
} from "@ui/pages/channels/pairing-link.ts";
import { createChannelPluginPresentation } from "./plugin-presentation-loader";
import { resolveChannelLabel, resolveChannelOrder } from "./channel-display";
import type { ChannelPairingPrompt, ChannelSaveFeedback } from "@ui/pages/channels/view.types.ts";
import {
  NO_NATIVE_CHANNEL_SETTINGS,
  type ChannelMutation,
  type ChannelSettingsHooks,
  type ChannelSettingsPresentation,
  type ChannelsProps,
} from "./channel-props";
import { createWhatsAppSetupActions } from "./whatsapp-setup";
import { createChannelSetup } from "./wizard-setup";

registerRouteSubtitlesEnglish();

const CHANNEL_PAIRING_POLL_INTERVAL_MS = 30_000;
export const CHANNELS_DOCS_URL = "https://docs.openclaw.ai/channels";

export function createChannelsPageState(
  context: ApplicationContext,
  createDetails: (hooks: ChannelSettingsHooks) => ChannelSettingsPresentation = () =>
    NO_NATIVE_CHANNEL_SETTINGS,
) {
  const injector = inject(Injector);
  const channelCapability = context.acquireChannels(createChannelCapability);
  channelCapability.syncConfigEditsScope(gatewayPresentationScope(context.gateway).key);
  const selectedChannel = signal<string | null>(
    channelCapability.takeConfigReview() ?? linkedChannel(context),
  );
  const savingChannel = signal<string | null>(null);
  const savedChannel = signal<string | null>(null);
  const saveFeedback = signal<ChannelSaveFeedback | null>(null);
  let interruptedSave: { channelId: string; edits: readonly ChannelConfigEdit[] } | null = null;
  const pairingChannelFilter = signal<string | null>(null);
  const pairingAccountFilter = signal<string | null>(null);
  const pairingNotice = signal<string | null>(null);
  const operations: {
    prompt: ChannelPairingPrompt | null;
  } = { prompt: null };
  let publishOperations = () => {};
  const operationState = projectMutableSource(operations, (source) => source);
  publishOperations = operationState.publish;
  function updateOperations(patch: Partial<typeof operations>) {
    Object.assign(operations, patch);
    publishOperations();
  }
  let active = true;
  const pairingPoll = createVisiblePoll(CHANNEL_PAIRING_POLL_INTERVAL_MS, pollPairing);
  let pairingRoot: HTMLElement | undefined;
  const gatewayProjection = projectOwner(context.gateway, (source) => source.snapshot);
  const channelsProjection = projectChannels(channelCapability);
  const configProjection = projectRuntimeConfig(context.runtimeConfig);
  const people = projectPairingPeople(context.gateway);
  const settings = projectSource(context.theme, {
    read: () => loadSettings().showAdvancedSettings === true,
    subscribe: (theme, notify) => theme?.subscribe(notify) ?? (() => {}),
    equality: "revision",
  });

  const pluginPresentation = createChannelPluginPresentation({
    details: createDetails({
      getContext: () => context,
      getProps: () => ({ ...viewProps(), mutationBusy: mutationBusy() }),
      getConnection: () => connection,
    }),
    getContext: () => context,
    getChannelIds: () => resolveChannelOrder(channelsProjection.read().channelsSnapshot),
    isConnected: () => active && context.gateway.snapshot.phase === "connected",
  });

  const wizardHost = createChannelSetup({
    getContext: () => context,
    channels: channelCapability,
    clearSelection: () => clearChannelDetail(),
    presentWizard: (pending) => runMutation("wizard", pending),
    retire: () => {
      retireMutation("wizard");
      retireMutation("whatsapp");
    },
    startWhatsApp: (force, accountId): Promise<void> =>
      whatsapp.controls.onWhatsAppStart(force, accountId),
    openChat: (agentId) =>
      agentId ? openAgentMainChat(context, agentId) : openDefaultAgentMainChat(context),
  });

  let schemaLoadStarted = false;
  let gatewayPairingAuthSignature: string | null = null;
  let canManagePairing = false;
  let canAdmin = false;
  const connection = new GatewayPageBinding(() => publishOperations(), {
    getGateway: () => context.gateway,
    onSnapshot: handleGatewaySnapshot,
  });
  const mutations = signal<readonly { kind: ChannelMutation; epoch: number }[]>([]);
  const mutationBusy = computed(() => {
    operationState.read();
    const { epoch } = connection;
    const busy = (kind: ChannelMutation) =>
      mutations().some((entry) => entry.kind === kind && entry.epoch === epoch);
    return {
      config: busy("config"),
      pairing: busy("pairing"),
      whatsapp: busy("whatsapp"),
      wizard: busy("wizard"),
    };
  });
  const lifetimes = {
    config: Promise.withResolvers<void>(),
    pairing: Promise.withResolvers<void>(),
    whatsapp: Promise.withResolvers<void>(),
    wizard: Promise.withResolvers<void>(),
  };
  const isCurrent = (capturedEpoch: number) => active && capturedEpoch === connection.epoch;
  function retireMutation(kind?: ChannelMutation) {
    for (const key of kind ? [kind] : (["config", "pairing", "whatsapp", "wizard"] as const)) {
      lifetimes[key].resolve();
      lifetimes[key] = Promise.withResolvers<void>();
    }
  }

  async function runMutation(kind: ChannelMutation, pending: Promise<unknown>): Promise<void> {
    const entry = { kind, epoch: connection.epoch };
    const retired = lifetimes[kind].promise;
    if (isCurrent(entry.epoch)) {
      mutations.update((open) => [...open, entry]);
    }
    try {
      await Promise.race([pending, retired]);
    } catch (error) {
      if (isCurrent(entry.epoch)) {
        showToast({ severity: "error", message: formatUiError(error) });
      }
    } finally {
      mutations.update((open) => open.filter((candidate) => candidate !== entry));
    }
  }

  function handleGatewaySnapshot(change: GatewayPageChange) {
    const { snapshot, initial, identityChanged } = change;
    channelCapability.syncConfigEditsScope(gatewayPresentationScope(context.gateway).key);
    const transportChanged = change.clientChanged || change.connectionChanged;
    if (identityChanged || transportChanged) {
      retireMutation();
    }
    const connected = snapshot.phase === "connected";
    const pairingAccess = connected
      ? hasOperatorPairingAccess(snapshot.hello?.auth ?? null)
      : canManagePairing;
    const adminAccess = connected ? hasOperatorAdminAccess(snapshot.hello?.auth ?? null) : canAdmin;
    if (!adminAccess) {
      retireMutation("config");
      retireMutation("whatsapp");
      retireMutation("wizard");
    }
    const pairingAuthSignature = connected
      ? resolveChannelPairingAuthSignature(snapshot)
      : gatewayPairingAuthSignature;
    const pairingAuthChanged = !initial && gatewayPairingAuthSignature !== pairingAuthSignature;
    if (identityChanged) {
      pluginPresentation.reset();
    } else if (transportChanged) {
      pluginPresentation.invalidateRequests();
    }
    if (identityChanged || pairingAuthChanged || (connected && !pairingAccess)) {
      retireMutation("pairing");
      updateOperations({ prompt: null });
      setPairingFilter(null, null);
      pairingNotice.set(null);
    }
    gatewayPairingAuthSignature = pairingAuthSignature;
    canManagePairing = !identityChanged || connected ? pairingAccess : false;
    canAdmin = !identityChanged || connected ? adminAccess : false;
    pluginPresentation.details.sync();
    if (snapshot.phase === "connected" && snapshot.client && pairingAccess) {
      pairingPoll.start();
    } else {
      pairingPoll.stop();
    }
    if (snapshot.phase === "connected" && snapshot.client) {
      whatsapp.resume(change, adminAccess);
      if (!initial) {
        ensureInitialData();
      }
      void confirmInterruptedSave();
      if (!initial && (identityChanged || transportChanged)) {
        void channelCapability.refresh(false);
      }
      if (
        !initial &&
        (identityChanged || transportChanged || pairingAuthChanged) &&
        pairingAccess
      ) {
        void channelCapability.refreshPairing();
      }
    } else {
      schemaLoadStarted = false;
    }
  }

  function ensureInitialData() {
    const gateway = context.gateway.snapshot;
    const client = gateway.client;
    if (gateway.phase !== "connected" || !client) {
      return;
    }

    pluginPresentation.ensure(client);

    const channels = channelCapability.state;
    const config = context.runtimeConfig.state;
    if (!channels.channelsSnapshot && !channels.channelsLoading) {
      void channelCapability.refresh(false);
    }
    if (
      hasOperatorPairingAccess(gateway.hello?.auth ?? null) &&
      !channels.pairingSnapshot &&
      !channels.pairingLoading
    ) {
      void channelCapability.refreshPairing();
    }
    if (!config.configSnapshot && !config.configLoading) {
      void context.runtimeConfig.ensureLoaded();
    }
    if (!config.configSchema && !config.configSchemaLoading && !schemaLoadStarted) {
      schemaLoadStarted = true;
      void context.runtimeConfig.ensureSchemaLoaded();
    }
  }

  function pollPairing() {
    const snapshot = context.gateway.snapshot;
    if (
      active &&
      snapshot.phase === "connected" &&
      hasOperatorPairingAccess(snapshot.hello?.auth ?? null)
    ) {
      void channelCapability.refreshPairing({ background: true });
    }
  }

  function setShowAdvancedSettings(enabled: boolean) {
    patchSettings({ showAdvancedSettings: enabled });
    context.theme.refresh();
  }

  function hasUnsavedConfig(channelId: string) {
    return Boolean(channelCapability.state.configEdits[channelId]);
  }

  async function saveChannelConfig(
    channelId: string,
    onSaved?: () => void,
    retry = true,
  ): Promise<boolean> {
    const edits = channelCapability.state.configEdits[channelId];
    if (!edits) {
      onSaved?.();
      return true;
    }
    const bases = channelCapability.state.configEditBases[channelId] ?? [];
    const config = context.runtimeConfig.state;
    const client = config.client;
    const configEpoch = currentConfigConnectionEpoch(config);
    let conflicts: Array<Array<string | number>> = [];
    let sent = false;
    interruptedSave = null;
    saveFeedback.set(null);
    savingChannel.set(channelId);
    const patched = await context.runtimeConfig
      .patchFromSnapshot((snapshot) => {
        conflicts = findChannelConfigConflicts(bases, snapshot);
        if (conflicts.length > 0) {
          return { options: { raw: {}, note: "", canDispatch: () => false } };
        }
        const built = buildChannelConfigPatch({
          base: resolveChannelConfigValue(snapshot, channelId),
          channelId,
          edits: keptChannelEdits(config, channelId, snapshot, edits),
          schema: config.configSchema,
        });
        return {
          options: {
            raw: built?.patch ?? {},
            replacePaths: built?.replacePaths,
            note: `channels: update ${channelId}`,
            canDispatch: () => {
              sent = true;
              return true;
            },
          },
        };
      })
      .finally(() => savingChannel.set(null));
    if (patched) {
      finishChannelSave(channelId, edits, onSaved);
      return true;
    }
    if (conflicts.length > 0) {
      saveFeedback.set({ channelId, kind: "conflict", paths: conflicts });
      return false;
    }
    if (client && !isCurrentConfigConnection(config, client, configEpoch)) {
      if (sent) {
        interruptedSave = { channelId, edits };
        saveFeedback.set({ channelId, kind: "interrupted" });
        void confirmInterruptedSave();
      } else {
        saveFeedback.set({ channelId, kind: "notSaved" });
      }
      return false;
    }
    if (retry && config.configAutoSaveStatus === "conflict" && !config.configFormDirty) {
      await context.runtimeConfig.discardDraft({ reloadOnly: true });
      return saveChannelConfig(channelId, onSaved, false);
    }
    if (sent && config.lastError) {
      saveFeedback.set({ channelId, kind: "error", message: config.lastError });
    }
    return false;
  }

  function finishChannelSave(
    channelId: string,
    edits: readonly ChannelConfigEdit[],
    onSaved?: () => void,
  ) {
    if (channelCapability.state.configEdits[channelId] === edits) {
      channelCapability.discardConfigEdits(channelId);
      savedChannel.set(channelId);
      onSaved?.();
    }
    channelCapability.invalidateStatus();
  }

  async function confirmInterruptedSave() {
    const pending = interruptedSave;
    if (!pending || !active || context.gateway.snapshot.phase !== "connected") {
      return;
    }
    interruptedSave = null;
    const { channelId, edits } = pending;
    const config = context.runtimeConfig.state;
    const previous = config.configSnapshot;
    await context.runtimeConfig.refresh();
    if (config.configSnapshot === previous || !config.connected) {
      interruptedSave ??= pending;
      return;
    }
    const saved = resolveEditableSnapshotConfig(config.configSnapshot);
    if (!active || !saved || channelCapability.state.configEdits[channelId] !== edits) {
      return;
    }
    const landed =
      buildChannelConfigPatch({
        base: resolveChannelConfigValue(saved, channelId),
        channelId,
        edits: keptChannelEdits(config, channelId, saved, edits),
        schema: config.configSchema,
      }) === null;
    saveFeedback.set(landed ? null : { channelId, kind: "notSaved" });
    if (landed) {
      finishChannelSave(channelId, edits);
    }
  }

  function resolveConfigConflict(channelId: string, choice: "keep" | "latest") {
    const edits = channelCapability.state.configEdits[channelId] ?? [];
    const bases = channelCapability.state.configEditBases[channelId] ?? [];
    const saved = resolveEditableSnapshotConfig(context.runtimeConfig.state.configSnapshot);
    if (!saved) {
      return;
    }
    if (choice === "keep") {
      channelCapability.replaceConfigEdits(
        channelId,
        edits,
        rebaseChannelConfigEdits(bases, saved),
      );
    } else {
      const kept = dropConflictingChannelConfigEdits(
        edits,
        bases,
        findChannelConfigConflicts(bases, saved),
      );
      channelCapability.replaceConfigEdits(channelId, kept.edits, kept.bases);
    }
    saveFeedback.set(null);
    if (channelCapability.state.configEdits[channelId]) {
      void runMutation("config", saveChannelConfig(channelId));
    }
  }

  async function discardChannelConfig(channelId: string, onDiscarded?: () => void) {
    channelCapability.discardConfigEdits(channelId);
    pluginPresentation.details.reset(channelId);
    if (interruptedSave?.channelId === channelId) {
      interruptedSave = null;
    }
    savedChannel.set(null);
    saveFeedback.set(null);
    onDiscarded?.();
    const config = context.runtimeConfig.state;
    if (config.lastError && !config.configFormDirty) {
      await context.runtimeConfig.discardDraft({ reloadOnly: true });
    }
  }

  const { closeChannelDetail, resolveUnsavedConfig } = createChannelConfigNavigation({
    selectedChannel,
    needsSaveDecision: (id) =>
      hasUnsavedConfig(id) && (savingChannel() === id || saveFeedback()?.channelId === id),
    saveChannelConfig,
    discardChannelConfig,
    clearChannelDetail,
    label: (id) => resolveChannelLabel(viewProps(), id),
  });

  function clearChannelDetail() {
    retireMutation("config");
    retireMutation("whatsapp");
    savedChannel.set(null);
    saveFeedback.set(null);
    selectedChannel.set(null);
  }

  async function startChannelSetup(channelId: string | null) {
    const open = selectedChannel();
    const edited = Object.keys(channelCapability.state.configEdits).toSorted(
      (left, right) => Number(right === open) - Number(left === open),
    );
    for (const id of edited) {
      if (hasUnsavedConfig(id) && !(await resolveUnsavedConfig(id))) {
        return;
      }
    }
    if (active && canAdmin && context.gateway.snapshot.phase === "connected") {
      wizardHost.startSetup(channelId);
    }
  }

  function noteUnsavedConfigOnLeave() {
    const channelIds = Object.keys(channelCapability.state.configEdits);
    if (channelIds.length === 0) {
      return;
    }
    const props = viewProps();
    const labels = channelIds.map((channelId) => resolveChannelLabel(props, channelId));
    const [only] = channelIds.length === 1 ? channelIds : [];
    showToast({
      severity: "error",
      actionPrimary: true,
      message:
        only !== undefined
          ? t("channels.config.unsavedOnLeave", { channel: resolveChannelLabel(props, only) })
          : t("channels.config.unsavedOnLeaveMany", {
              channels: new Intl.ListFormat(getLocale(), { type: "conjunction" }).format(labels),
            }),
      actionLabel: t("channels.config.review"),
      onAction: () => {
        if (only !== undefined) {
          channelCapability.requestConfigReview(only);
        }
        void context.router.navigate("channels", context);
      },
      durationMs: 12_000,
    });
  }

  function reconcilePairingFilter(snapshot: ChannelsPairingListResult | null) {
    if (!snapshot || !pairingChannelFilter()) {
      return;
    }
    const channelAccounts = snapshot.accounts.filter(
      (account) => account.channel === pairingChannelFilter(),
    );
    if (channelAccounts.length === 0) {
      setPairingFilter(null, null);
      return;
    }
    if (
      pairingAccountFilter() &&
      !channelAccounts.some((account) => account.accountId === pairingAccountFilter())
    ) {
      pairingAccountFilter.set(null);
    }
  }

  function setPairingFilter(channel: string | null, accountId: string | null) {
    pairingChannelFilter.set(channel);
    pairingAccountFilter.set(channel ? accountId : null);
  }

  function reviewPairingAccount(channel: string, accountId: string) {
    selectedChannel.set(null);
    setPairingFilter(channel, accountId);
    afterNextRender(
      () => {
        if (active) {
          pairingRoot?.scrollIntoView({
            behavior: resolveScrollBehavior(),
            block: "start",
          });
        }
      },
      { injector },
    );
  }

  function openPairingPrompt(kind: ChannelPairingPrompt["kind"], request: ChannelsPairingRequest) {
    if (channelCapability.state.pairingBusy) {
      return;
    }
    pairingNotice.set(null);
    updateOperations({
      prompt: {
        kind,
        request,
        notify: false,
        bootstrapCommandOwner: false,
        linkProfileId: null,
      },
    });
  }

  function patchPairingPrompt(patch: Parameters<ChannelsProps["onPairingPromptChange"]>[0]) {
    if (!operations.prompt) {
      return;
    }
    updateOperations({ prompt: { ...operations.prompt, ...patch } });
  }

  async function confirmPairingPrompt() {
    const prompt = operations.prompt;
    if (!prompt) {
      return;
    }
    const target = {
      channel: prompt.request.channel,
      accountId: prompt.request.accountId,
      requestId: prompt.request.requestId,
    };
    try {
      if (prompt.kind === "dismiss") {
        const dismissed = await channelCapability.dismissPairing(target);
        if (dismissed && operations.prompt === prompt) {
          updateOperations({ prompt: null });
          pairingNotice.set(t("channels.pairing.dismissedNotice"));
        }
        return;
      }

      const linked = prompt.linkProfileId
        ? pairingLinkLabel(people.read(), prompt.linkProfileId)
        : "";
      const result = await channelCapability.approvePairing({
        ...target,
        notify: prompt.notify,
        bootstrapCommandOwner: prompt.bootstrapCommandOwner,
        ...(prompt.linkProfileId ? { linkProfileId: prompt.linkProfileId } : {}),
      });
      if (result && operations.prompt === prompt) {
        updateOperations({ prompt: null });
        pairingNotice.set(formatPairingApprovalNotice(result, linked));
      }
    } catch (error) {
      if (!active || operations.prompt?.request !== prompt.request) {
        return;
      }
      const responseCode = isGatewayProtocolResponseError(error) ? error.gatewayCode : undefined;
      const forbidden = responseCode === ErrorCodes.FORBIDDEN;
      const rejected = forbidden || responseCode === ErrorCodes.INVALID_REQUEST;
      showToast({
        severity: "error",
        message: t(
          prompt.kind === "approve"
            ? rejected
              ? "channels.pairing.approveFailed"
              : "channels.pairing.approveUnconfirmed"
            : rejected
              ? "channels.pairing.dismissFailed"
              : "channels.pairing.dismissUnconfirmed",
        ),
        description: t(
          forbidden
            ? "channels.pairing.permissionDeniedNextStep"
            : "channels.pairing.checkRequestBeforeRetry",
        ),
      });
    }
  }

  const whatsapp = createWhatsAppSetupActions(
    channelCapability,
    () => wizardHost,
    (pending) => runMutation("whatsapp", pending),
    () => pluginPresentation.details.sync(),
  );

  function viewProps(): ChannelsProps {
    operationState.read();
    gatewayProjection.read();
    const channels = channelsProjection.read();
    const config = configProjection.read().state;
    return {
      channels,
      config,
      configEdits: channels.configEdits,
      savingChannel: savingChannel(),
      savedChannel: savedChannel(),
      saveFeedback: saveFeedback(),
      presentation: pluginPresentation,
      wizardHost,
      pairingChannelFilter: pairingChannelFilter(),
      pairingAccountFilter: pairingAccountFilter(),
      pairingPrompt: operations.prompt,
      pairingNotice: pairingNotice(),
      canManagePairing,
      canAdmin,
      pairingLinkTargets:
        canAdmin && operations.prompt?.kind === "approve"
          ? readPairingLinkTargets(people.read(), context.gateway.snapshot.selfUser?.id)
          : null,
      showAdvancedSettings: settings.read(),
      onPairingRoot: (element) => {
        pairingRoot = element;
      },
      selectedChannel: selectedChannel(),
      onShowDetail: (channel) => {
        retireMutation("config");
        retireMutation("whatsapp");
        selectedChannel.set(channel);
      },
      onCloseDetail: closeChannelDetail,
      onStartSetup: (channelId) => void startChannelSetup(channelId),
      onRefresh: (probe) => void channelCapability.refresh(probe),
      onPairingRefresh: () => void channelCapability.refreshPairing(),
      onPairingFilterChange: setPairingFilter,
      onPairingReviewAccount: reviewPairingAccount,
      onPairingApprove: (request) => openPairingPrompt("approve", request),
      onPairingDismiss: (request) => openPairingPrompt("dismiss", request),
      onPairingPromptChange: patchPairingPrompt,
      onPairingPromptCancel: () => {
        retireMutation("pairing");
        updateOperations({ prompt: null });
      },
      onPairingPromptConfirm: () => void runMutation("pairing", confirmPairingPrompt()),
      ...whatsapp.controls,
      onShowAdvancedSettings: setShowAdvancedSettings,
      onConfigPatch: (channelId, path, value) => {
        savedChannel.set(null);
        editChannelField(channelCapability, context.runtimeConfig.state, channelId, {
          path,
          value,
        });
      },
      onConfigSave: (channelId) => void runMutation("config", saveChannelConfig(channelId)),
      onConfigDiscard: (channelId) => void discardChannelConfig(channelId),
      onConfigConflict: resolveConfigConflict,
    };
  }
  connection.connect();
  void context.runtimeConfig.ensureLoaded().catch(() => undefined);
  const applyChannels = () => {
    const review = channelCapability.takeConfigReview();
    if (review) {
      selectedChannel.set(review);
    }
    pluginPresentation.details.sync();
    reconcilePairingFilter(channelCapability.state.pairingSnapshot);
    pluginPresentation.ensure(context.gateway.snapshot.client);
  };
  const stopChannels = channelsProjection.subscribe(applyChannels);
  applyChannels();
  const applyConfig = () => {
    pluginPresentation.details.sync();
    ensureInitialData();
  };
  const stopConfig = configProjection.subscribe(applyConfig);
  applyConfig();
  let location = context.router.getState().location;
  const stopNavigation = context.router.subscribe((state) => {
    if (state.location !== location) {
      selectedChannel.update((open) => linkedChannel(context, state.location, location, open));
      if (state.location.hash !== location.hash || state.location.search !== location.search) {
        pluginPresentation.details.sync();
      }
      location = state.location;
      retireMutation();
    }
  });
  inject(DestroyRef).onDestroy(() => {
    noteUnsavedConfigOnLeave();
    active = false;
    retireMutation();
    stopNavigation();
    stopChannels();
    stopConfig();
    connection.dispose();
  });
  return {
    /** Everything the page shows, with its actions. */
    props: computed<ChannelsProps>(() => ({ ...viewProps(), mutationBusy: mutationBusy() })),
  };
}
