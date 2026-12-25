import { asNullableRecord as asRecord } from "@openclaw/normalization-core/record-coerce";
import { computed, DestroyRef, inject, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createWizardLogin } from "./wizard-login";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import { projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import { projectOwner, projectSource } from "@ui/lib/reactive/projection.ts";
import {
  modelProviderConfigBusy,
  modelProviderConfigMutationBlockedReason,
  modelProviderErrorMessage,
  runModelProviderConfigMutation,
  type ModelProviderRowMessage,
} from "@ui/pages/model-providers/config-mutation.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import {
  installedAgentStatus,
  type InstalledAgent,
} from "@ui/pages/model-providers/installed-agent-status.ts";

const INSTALLED_AGENTS_METHOD = "acpx.agents.list";

type InstalledInventory = {
  agents: InstalledAgent[] | null;
  failure?: { error: unknown };
};

type InstalledAgentsOptions = {
  gateway: GatewayPageBinding;
  context: ApplicationContext;
  /** The model providers shown next to the agents, for each agent's sign-in and model status. */
  cards: () => readonly ModelProviderCard[];
  catalogDiscovering: () => boolean;
  retryDiscovery: () => void;
};

type Identity = { epoch: number; agentId: string | null; selectionRevision: number };

export function createInstalledAgents(options: InstalledAgentsOptions) {
  const context = options.context;
  const gatewayState = projectOwner(context.gateway, (source) => source.snapshot);
  const config = projectRuntimeConfig(context.runtimeConfig);
  const overlays = projectOwner(context.overlays, (source) => source.snapshot);
  let publish: (() => void) | undefined;
  const notify = () => publish?.();
  let installed: InstalledAgent[] | null = null;
  let listClient: GatewayBrowserClient | null | undefined;
  let listEpoch = -1;
  // The last finished read stays on screen while the next one runs.
  let displayed: InstalledInventory = { agents: installed };
  let checking = false;
  const currentList = () =>
    listClient !== null &&
    listClient !== undefined &&
    options.gateway.isCurrent({ client: listClient, epoch: listEpoch });
  const listRequest = createPageRequest(notify, {
    task: (client: GatewayBrowserClient, { signal }) =>
      client.request<{ agents: InstalledAgent[] }>(INSTALLED_AGENTS_METHOD, {}, { signal }),
    onComplete: (result) => {
      if (currentList()) {
        installed = result.agents;
      }
      finishListRead({ agents: installed });
    },
    onError: (error) => {
      finishListRead({
        agents: installed,
        ...(currentList() ? { failure: { error } } : {}),
      });
    },
  });
  const finishListRead = (outcome: InstalledInventory) => {
    displayed = outcome;
    checking = false;
  };
  const pending = new Set<string>();
  let presentationLifetime = Promise.withResolvers<void>();
  let presentationIdentity: Identity = {
    epoch: options.gateway.epoch,
    agentId: context.settingsAgentSelection.state.selectedId,
    selectionRevision: context.settingsAgentSelection.intentRevision,
  };
  const messages = new Map<string, ModelProviderRowMessage>();
  let enablement: {
    client: GatewayBrowserClient;
    epoch: number;
    agentId: string;
    selectionRevision: number;
    agent: InstalledAgent;
  } | null = null;

  const wizard = createWizardLogin({
    getClient: () => enablement?.client ?? null,
    getAgentId: () => enablement?.agentId ?? null,
    onClose: () => closeEnablement(),
    onAnswer: (value, includeValue) => {
      const target = enablement;
      if (target && isCurrentEnablement(target)) {
        void presentEnablementStep(target, wizard.runner.answer(value, includeValue));
      }
    },
    onBackgroundCompletion: async () => {
      const target = enablement;
      if (target) {
        await reconcileEnablement(target);
      }
    },
    requestFailedMessage: () => t("modelProviders.requestFailed"),
    sessionExpiredMessage: () => t("modelProviders.installedAgents.sessionExpired"),
    finishingMessage: () => t("modelProviders.saving"),
  });
  const projection = projectSource(null, {
    read: () => ({
      agents: installed,
      displayed,
      checking,
      pending,
      messages,
      enablement,
      presentationIdentity,
    }),
    subscribe: (_, listener) => {
      publish = listener;
      return () => (publish = undefined);
    },
    equality: "revision",
  });
  const wizardSteps = signal<readonly { identity: Identity }[]>([]);
  const toggles = signal<readonly { identity: Identity; agentId: string; enabled: boolean }[]>([]);
  const wizardSaving = computed(() => {
    const { presentationIdentity: identity } = projection.read();
    return wizardSteps().some((step) => step.identity === identity);
  });

  async function presentEnablementStep(
    target: NonNullable<typeof enablement>,
    step: Promise<unknown>,
  ) {
    const entry = { identity: presentationIdentity };
    const retired = presentationLifetime.promise;
    const operation = step.then(() => reconcileEnablement(target));
    await Promise.resolve();
    try {
      if (isCurrentEnablement(target)) {
        wizardSteps.update((steps) => [...steps, entry]);
      }
      await Promise.race([operation, retired]);
    } catch (error) {
      if (isCurrentEnablement(target)) {
        messages.set(target.agent.id, { kind: "error", text: modelProviderErrorMessage(error) });
        notify();
      }
    } finally {
      wizardSteps.update((steps) => steps.filter((step) => step !== entry));
    }
  }

  async function presentToggle(
    agentId: string,
    enabled: boolean,
    operation: Promise<unknown>,
    isCurrent: () => boolean,
  ) {
    const entry = { identity: presentationIdentity, agentId, enabled };
    const retired = presentationLifetime.promise;
    await Promise.resolve();
    try {
      if (isCurrent()) {
        toggles.update((entries) => [...entries, entry]);
      }
      await Promise.race([operation, retired]);
    } catch (error) {
      if (isCurrent()) {
        messages.set(agentId, { kind: "error", text: modelProviderErrorMessage(error) });
        notify();
      }
    } finally {
      toggles.update((entries) => entries.filter((candidate) => candidate !== entry));
    }
  }

  function synchronize(): void {
    const gateway = options.gateway;
    const selection = context.settingsAgentSelection;
    if (
      presentationIdentity.epoch !== gateway.epoch ||
      presentationIdentity.agentId !== selection.state.selectedId ||
      presentationIdentity.selectionRevision !== selection.intentRevision
    ) {
      presentationIdentity = {
        epoch: gateway.epoch,
        agentId: selection.state.selectedId,
        selectionRevision: selection.intentRevision,
      };
      pending.clear();
      messages.clear();
      closeEnablement();
    }
    if (enablement && !isCurrentEnablement(enablement)) {
      closeEnablement();
    }
    const client = gateway.connected && available() ? gateway.client : null;
    if (client !== listClient || gateway.epoch !== listEpoch) {
      void load(client, gateway.epoch);
    }
  }

  function cancel(): void {
    listRequest.cancel();
    finishListRead({ agents: installed });
  }

  async function load(
    client = options.gateway.connected && available() ? options.gateway.client : null,
    epoch = options.gateway.epoch,
  ): Promise<void> {
    cancel();
    listClient = client;
    listEpoch = epoch;
    if (!client) {
      notify();
      return;
    }
    checking = true;
    await listRequest.run(client);
  }

  function subscribe(gateway: ApplicationContext["gateway"]): () => void {
    return gateway.subscribeEvents((event) => {
      if (event.event === "config.changed" && installed !== null && pending.size === 0) {
        void load();
      }
    });
  }

  function reset(resetOptions: { preserveVisibleData?: boolean } = {}): void {
    closeEnablement();
    cancel();
    listClient = null;
    listEpoch = options.gateway.epoch;
    pending.clear();
    messages.clear();
    if (!resetOptions.preserveVisibleData) {
      installed = null;
    }
    finishListRead({ agents: installed });
    notify();
  }

  function owns(providerId: string): boolean {
    return Boolean(projection.read().agents?.some((agent) => agent.runtimeId === providerId));
  }

  function filterProviders(cards: ModelProviderCard[]): ModelProviderCard[] {
    return cards.filter((card) => !owns(card.id));
  }

  function available(): boolean {
    if (!options.gateway.connected && installed !== null) {
      return true;
    }
    return canCallGatewayMethod(gatewayState.read(), INSTALLED_AGENTS_METHOD, "operator.read");
  }

  function blockedReason(): string | null {
    i18nRevision();
    config.read();
    gatewayState.read();
    overlays.read();
    return modelProviderConfigMutationBlockedReason(context);
  }

  function isCurrentEnablement(target: NonNullable<typeof enablement>): boolean {
    const selection = context.settingsAgentSelection;
    return (
      enablement === target &&
      options.gateway.isCurrent(target) &&
      selection.state.selectedId === target.agentId &&
      selection.intentRevision === target.selectionRevision
    );
  }

  function closeEnablement(): void {
    presentationLifetime.resolve();
    presentationLifetime = Promise.withResolvers<void>();
    const target = enablement;
    enablement = null;
    wizard.reset();
    if (target) {
      pending.delete(target.agent.id);
    }
    notify();
  }

  async function reconcileEnablement(target: NonNullable<typeof enablement>): Promise<void> {
    const phase = wizard.runner.state.phase;
    if (
      !isCurrentEnablement(target) ||
      (phase !== "done" && phase !== "error" && phase !== "cancelled")
    ) {
      return;
    }
    try {
      await context.runtimeConfig.refresh();
      if (isCurrentEnablement(target)) {
        await load(target.client, target.epoch);
        if (phase === "done") {
          options.retryDiscovery();
        }
      }
    } catch (error) {
      if (isCurrentEnablement(target)) {
        messages.set(target.agent.id, {
          kind: "warning",
          text: modelProviderErrorMessage(error),
        });
      }
    } finally {
      if (isCurrentEnablement(target)) {
        pending.delete(target.agent.id);
        notify();
      }
    }
  }

  function setEnabled(agent: InstalledAgent, enabled: boolean): boolean {
    const scope = options.gateway.capture();
    const selection = context.settingsAgentSelection;
    const agentId = selection.state.selectedId;
    const selectionRevision = selection.intentRevision;
    if (
      !scope ||
      blockedReason() ||
      modelProviderConfigBusy(context) ||
      pending.has(agent.id) ||
      enablement !== null ||
      !agentId
    ) {
      return false;
    }
    if (enabled) {
      const target = {
        ...scope,
        agentId,
        selectionRevision,
        agent,
      };
      enablement = target;
      pending.add(agent.id);
      messages.delete(agent.id);
      const step = wizard.runner.startRuntime(
        {
          agentId,
          runtimeId: agent.runtimeId,
          configPatch: {
            plugins: { entries: { acpx: { config: { nativeAgents: { [agent.id]: true } } } } },
          },
        },
        agent.name,
      );
      notify();
      const operation = presentEnablementStep(target, step);
      void presentToggle(agent.id, enabled, operation, () => isCurrentEnablement(target));
      return true;
    }
    pending.add(agent.id);
    const isCurrent = () => options.gateway.isCurrent(scope);
    const isCurrentAgent = () =>
      selection.state.selectedId === agentId && selection.intentRevision === selectionRevision;
    const operation = runModelProviderConfigMutation(
      {
        runtimeConfig: context.runtimeConfig,
        isCurrentClient: isCurrent,
        isCurrentAgent,
        setBusy: (busy) => {
          if (!busy) {
            pending.delete(agent.id);
          }
          notify();
        },
        setMessage: (message) => {
          if (message) {
            messages.set(agent.id, message);
          } else {
            messages.delete(agent.id);
          }
          notify();
        },
      },
      {
        raw: {
          plugins: { entries: { acpx: { config: { nativeAgents: { [agent.id]: enabled } } } } },
        },
        note: t("modelProviders.installedAgents.note"),
      },
    ).then(() => {
      if (isCurrent()) {
        pending.delete(agent.id);
        void load();
      }
    });
    void presentToggle(agent.id, enabled, operation, () => isCurrent() && isCurrentAgent());
    return true;
  }

  function agentRow(agent: InstalledAgent) {
    const snapshot = projection.read();
    const configObject = currentConfigObject(config.read().state);
    const entries = asRecord(asRecord(configObject?.plugins)?.entries);
    const nativeConfig = asRecord(asRecord(entries?.acpx)?.config);
    const configuredEnabled = asRecord(nativeConfig?.nativeAgents)?.[agent.id];
    const enabling = snapshot.enablement?.agent.id === agent.id && snapshot.pending.has(agent.id);
    const enabled =
      enabling || (typeof configuredEnabled === "boolean" ? configuredEnabled : agent.enabled);
    const toggle = toggles().findLast(
      (entry) => entry.agentId === agent.id && entry.identity === snapshot.presentationIdentity,
    );
    const { status, hint, canSignIn } = installedAgentStatus({
      agent,
      enabled,
      configuredEnabled,
      card: options.cards().find((entry) => entry.id === agent.runtimeId),
      discovering: options.catalogDiscovering,
    });
    const saving = toggle !== undefined || snapshot.pending.has(agent.id);
    return {
      agent,
      /** What the switch shows: the requested value while it is being saved. */
      enabled: toggle?.enabled ?? enabled,
      saving,
      status: { kind: status.kind, label: t(status.labelKey) },
      hint,
      canSignIn: canSignIn && !saving,
      blocked:
        blockedReason() !== null ||
        modelProviderConfigBusy(context) ||
        snapshot.enablement !== null,
      message: snapshot.messages.get(agent.id),
    };
  }

  const state = computed(
    () => {
      const snapshot = projection.read();
      const reported = snapshot.displayed.agents ?? [];
      const { failure } = snapshot.displayed;
      return {
        available: available(),
        blockedReason: blockedReason(),
        checking: snapshot.checking,
        refreshDisabled: snapshot.pending.size > 0,
        /** False until the first list arrived: show neither rows nor the empty text. */
        loaded: snapshot.agents !== null,
        failure: failure && !snapshot.checking ? modelProviderErrorMessage(failure.error) : null,
        rows: reported.filter((agent) => agent.installation !== "missing").map(agentRow),
        /** Names for the empty text when none of the known apps is on the gateway host. */
        knownApps: reported.map((agent) => agent.name),
      };
    },
    { equal: () => false },
  );
  /** The enablement wizard, or null while none is open. */
  const wizardView = computed(
    () => {
      const target = projection.read().enablement;
      return target
        ? {
            ...wizard.viewProps({
              mode: "prepare",
              doneMessage: t("modelProviders.installedAgents.enabled", {
                name: target.agent.name,
              }),
            }),
            busy: wizardSaving(),
          }
        : null;
    },
    { equal: () => false },
  );

  inject(DestroyRef).onDestroy(() => {
    presentationLifetime.resolve();
    publish = undefined;
    enablement = null;
    listClient = undefined;
    cancel();
  });
  return {
    get initialized() {
      const snapshot = projection.read();
      return !available() || snapshot.agents !== null || (currentList() && !listRequest.pending);
    },
    synchronize,
    subscribe,
    reset,
    owns,
    filterProviders,
    available,
    state,
    wizardView,
    /** Checks the gateway host again and rediscovers the model catalog. */
    refresh(): void {
      void load();
      options.retryDiscovery();
    },
    retry: () => void load(),
    /** False when the change cannot start now. */
    setEnabled(agentId: string, enabled: boolean): boolean {
      const agent = installed?.find((candidate) => candidate.id === agentId);
      return agent ? setEnabled(agent, enabled) : false;
    },
  };
}

export type InstalledAgents = ReturnType<typeof createInstalledAgents>;
