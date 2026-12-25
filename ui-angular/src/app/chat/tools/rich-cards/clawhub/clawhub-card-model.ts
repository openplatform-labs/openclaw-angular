import { computed, DestroyRef, inject, signal, untracked } from "@angular/core";
import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import { pathForPluginSettings } from "@ui/app-route-paths.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { resolveSafeExternalUrl } from "@ui/lib/open-external-url.ts";
import type { PluginInstallRequest } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { installPluginFromChatCard } from "@ui/pages/chat/components/chat-clawhub-card-install.ts";
import type {
  CardPresentation,
  CardStatus,
} from "@ui/pages/chat/components/chat-clawhub-card-status.ts";
import { pluginInstallOperations } from "@ui/pages/plugins/install-progress.ts";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { createPluginMcpLogin } from "../../../../pages/plugins/state/plugin-mcp-login";
import { resolvePluginCatalogIconUrl } from "../../../../pages/plugins/state/presentation";
import {
  previewStatus,
  readPluginStatus,
  readSkillStatus,
  restrictedStatus,
} from "./clawhub-card-read";
import {
  subscribeClawHubCardUpdates,
  TRANSCRIPT_PLUGIN_CARDS,
  type TranscriptPluginCards,
} from "./clawhub-card-updates";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The cards that somebody used in a transcript. They stay used when their row comes back. */
const selectedCards = new WeakMap<TranscriptPluginCards, Set<string>>();

export type ClawHubCardInputs = {
  readonly recommendation: ClawHubRecommendation | undefined;
  readonly agentId: string | undefined;
  readonly sessionKey: string | undefined;
};

/** `retained` is the last known status, shown while the gateway answers. */
type StatusRead =
  | { readonly phase: "pending"; readonly retained?: CardStatus }
  | { readonly phase: "ready"; readonly result: CardStatus }
  | { readonly phase: "failed" };

type Selection = {
  readonly id: string;
  readonly sessionKey?: string;
  readonly agentId?: string;
  /** What to do as soon as the status of the card is known. */
  intent?: "install" | "manage";
};

/**
 * A plugin or skill of ClawHub: whether it is installed, whether this person may install it, and
 * the sign-in to its services. Create it in the injection context of the card. Port of
 * ui/src/pages/chat/components/chat-clawhub-card-body.tsx.
 */
export function createClawHubCard(options: {
  readonly inputs: () => ClawHubCardInputs;
  readonly openListing: (install?: boolean) => void;
}) {
  const context = inject(APPLICATION_CONTEXT);
  const cards = inject(TRANSCRIPT_PLUGIN_CARDS);
  const inputs = () => untracked(options.inputs);
  let active = true;

  const read = signal<StatusRead>({ phase: "pending" });
  const presentation = signal<CardPresentation | undefined>(undefined);
  const catalogIconUrls = signal<Record<string, string>>({});
  const pluginIconUrls = signal<Record<string, string>>({});
  const loadedImage = signal<string | undefined>(undefined);
  const failedImages = signal<ReadonlySet<string>>(new Set());
  /** Counts what the owners below change in place: icons on their way, installations, phase. */
  const revision = signal(0);
  const notify = () => {
    if (active) {
      revision.update((value) => value + 1);
    }
  };

  let admittedStatus: CardStatus | undefined;
  let generation = 0;
  let controller: AbortController | undefined;
  let previousArgs: readonly unknown[] = [];
  let selection: Selection | undefined;
  let installAdmission = false;
  const connection = createGatewayConnectionLifecycle({ client: null, phase: "stopped" });
  const installations = pluginInstallOperations(context.gateway);
  const mcpLogin = createPluginMcpLogin(
    {
      get client() {
        return context.gateway.snapshot.client;
      },
      get snapshot() {
        return context.gateway.snapshot;
      },
      capture: () => connection.capture(),
      isCurrent: (scope) => connection.isCurrent(scope),
    },
    {
      getDetail: () => {
        const current = untracked(presentation);
        return current?.pluginId && current.inspection
          ? { pluginId: current.pluginId, inspection: current.inspection }
          : null;
      },
      getName: () => untracked(presentation)?.name,
      getChatOrigin: () => {
        const { sessionKey, agentId } = inputs();
        return sessionKey && agentId ? { sessionKey, agentId } : undefined;
      },
      refresh: async () => load(true),
      setMessage: () => undefined,
    },
  );
  const createIcons = (kind: "catalog" | undefined, urls: typeof catalogIconUrls) =>
    new PluginIconOwner({
      kind,
      getFetchContext: () => pluginIconFetchContext(context),
      isConnected: () => active && context.gateway.snapshot.phase === "connected",
      onUrlsChange: (next) => urls.set(next),
      onLoadingChange: notify,
    });
  const catalogIcons = createIcons("catalog", catalogIconUrls);
  const pluginIcons = createIcons(undefined, pluginIconUrls);

  function resetIcons(): void {
    catalogIcons.reset();
    pluginIcons.reset();
    loadedImage.set(undefined);
    failedImages.set(new Set());
    presentation.set(undefined);
  }

  function presentCard(card: CardPresentation): void {
    if (card.pluginId !== untracked(presentation)?.pluginId) {
      mcpLogin.reset();
      pluginIcons.reset();
    }
    presentation.set(card);
    if (card.pluginId) {
      pluginIcons.load(card.pluginId);
    }
    catalogIcons.syncCatalog([], card.iconUrl ? [card.iconUrl] : []);
  }

  /** Reads the status again if something changed that it depends on, or with `force` anyway. */
  function load(force = false): void {
    const { snapshot } = context.gateway;
    const { recommendation: card, agentId, sessionKey } = inputs();
    if (connection.transition(snapshot)) {
      if (selection) {
        selection.intent = undefined;
      }
      mcpLogin.reset();
      resetIcons();
    }
    notify();
    const scope = connection.capture();
    if (
      selection &&
      (selection.id !== card?.id ||
        selection.sessionKey !== sessionKey ||
        selection.agentId !== agentId)
    ) {
      selection = undefined;
    }
    const onInteraction = card?.kind === "plugin" && card.loadOn === "interaction";
    if (
      onInteraction &&
      !selection &&
      cards &&
      selectedCards.get(cards)?.has(JSON.stringify([sessionKey, agentId, card.id]))
    ) {
      selection = { id: card.id, sessionKey, agentId };
    }
    const preview = onInteraction && !selection;
    const args = [
      scope?.client,
      agentId,
      sessionKey,
      snapshot.hello,
      preview ? card : undefined,
      connection.epoch,
      card?.kind === "plugin" && !preview ? snapshot.pluginCapabilities?.generation : undefined,
      card?.id,
      card?.kind,
      card?.kind === "skill" ? card.registry : undefined,
    ];
    if ((!force || preview) && args.every((arg, index) => arg === previousArgs[index])) {
      return;
    }
    previousArgs = args;
    admittedStatus = undefined;
    controller?.abort();
    const requestGeneration = ++generation;
    if (!scope || !card) {
      read.set({ phase: "pending" });
      return;
    }
    if (preview) {
      if (untracked(presentation)) {
        mcpLogin.reset();
        resetIcons();
      }
      const result = previewStatus(card, snapshot);
      admittedStatus = result;
      read.set({ phase: "ready", result });
      return;
    }
    const canRead = hasOperatorReadAccess(snapshot.hello?.auth ?? null);
    const entry =
      card.kind === "plugin" && sessionKey && agentId && canRead
        ? cards?.admit(card.id, sessionKey, agentId, force || requestGeneration !== 1)
        : undefined;
    if (entry?.status) {
      admittedStatus = entry.status;
      presentCard(entry.status);
    }
    read.set({ phase: "pending", retained: entry?.status });
    controller = new AbortController();
    const { signal: abort } = controller;
    const current = () =>
      active && generation === requestGeneration && connection.isCurrent(scope);
    const previous = untracked(presentation);
    if (
      !previous ||
      previous.id !== card.id ||
      previous.kind !== card.kind ||
      (card.kind === "skill" && previous.registry !== card.registry)
    ) {
      resetIcons();
      presentCard(card);
    }
    const status =
      card.kind === "skill"
        ? readSkillStatus(card, scope.client, agentId, abort)
        : canRead
          ? readPluginStatus(card, scope.client, snapshot, abort)
          : Promise.resolve(restrictedStatus(card));
    status.then(
      (result) => {
        if (!current()) {
          return;
        }
        if (result.kind === "plugin" && result.installed) {
          installations.reconcilePluginInventory("installed", result.id, result.pluginId);
        }
        if (result.iconUrl && !untracked(catalogIconUrls)[result.iconUrl]) {
          catalogIcons.invalidate(result.iconUrl);
        }
        if (entry) {
          // Only what cannot go wrong while the row is away: an account can expire.
          entry.status =
            result.installed && !result.connection
              ? { ...result, install: undefined, inspection: undefined }
              : undefined;
        }
        admittedStatus = result;
        presentCard(result);
        read.set({ phase: "ready", result });
        const intent = selection?.intent;
        if (selection && intent) {
          selection.intent = undefined;
          if (intent === "install" ? result.canInstall : result.installed) {
            runPrimary(result);
          }
        }
      },
      () => {
        if (!current()) {
          return;
        }
        if (entry) {
          entry.status = undefined;
        }
        if (selection) {
          selection.intent = undefined;
        }
        read.set({ phase: "failed" });
      },
    );
  }

  const stopUpdates = subscribeClawHubCardUpdates(context.gateway, document, load);
  const stopInstallations = installations.subscribe(({ identity, settled }) => {
    const current = untracked(presentation);
    if (
      !identity ||
      identity === `install:${current?.id}` ||
      identity === `plugin:${current?.pluginId}`
    ) {
      notify();
      if (settled) {
        load(true);
      }
    }
  });
  inject(DestroyRef).onDestroy(() => {
    active = false;
    generation += 1;
    controller?.abort();
    stopUpdates();
    stopInstallations();
    connection.dispose();
    resetIcons();
  });

  const online = computed(() => {
    revision();
    return context.gateway.snapshot.phase === "connected";
  });
  const card = computed(
    (): CardPresentation | undefined => presentation() ?? options.inputs().recommendation,
  );
  const status = computed(() => {
    const current = read();
    return current.phase === "ready"
      ? current.result
      : current.phase === "pending"
        ? current.retained
        : undefined;
  });
  const statusPending = computed(() => {
    const current = read();
    return current.phase === "pending" && !current.retained;
  });
  const readFailed = computed(() => read().phase === "failed");
  const installProgress = computed(() => {
    revision();
    return (
      installations.progress.get(`install:${options.inputs().recommendation?.id}`) ??
      installations.progress.get(`plugin:${card()?.pluginId}`)
    );
  });
  const installing = computed(() => {
    const progress = installProgress();
    return progress !== undefined && progress.finishedAt === undefined;
  });
  const authState = computed(() => mcpLogin.dialog.state());
  const authorizing = computed(() => {
    const { phase } = authState();
    return phase === "starting" || phase === "step";
  });
  const pendingAccount = computed(() =>
    card()?.inspection?.mcpAuth?.find((entry) => entry.state !== "authorized"),
  );
  const authFailure = computed(
    () =>
      pendingAccount() !== undefined &&
      (mcpLogin.outcome() !== undefined || authState().phase === "error"),
  );
  const authorizationUrl = computed(() => {
    const current = authState();
    return current.phase === "step" && current.step.externalUrl
      ? (resolveSafeExternalUrl(current.step.externalUrl, window.location.href) ?? undefined)
      : undefined;
  });
  /** The sign-in asks for something, so that the link alone is not enough. */
  const interactiveAuth = computed(() => {
    const current = authState();
    if (current.phase !== "step") {
      return false;
    }
    const { step } = current;
    if (step.type === "note") {
      return !step.externalUrl;
    }
    return !(
      step.type === "progress" &&
      step.executor === "gateway" &&
      !step.deviceCode &&
      !step.reason &&
      authorizationUrl()
    );
  });
  const signedInPluginId = (result: CardStatus | undefined) =>
    result?.connection === "connected" && !result.disabled ? result.pluginId : undefined;

  const icon = computed(() => {
    const current = card();
    return current
      ? (resolvePluginCatalogIconUrl(
          { pluginId: current.pluginId, imageUrl: current.iconUrl },
          { pluginIconUrls: pluginIconUrls(), iconUrls: catalogIconUrls() },
          failedImages(),
        ) ?? undefined)
      : undefined;
  });
  const iconPending = computed(() => {
    revision();
    const src = icon();
    if (src) {
      return loadedImage() !== src;
    }
    const { pluginId, iconUrl } = card() ?? {};
    return Boolean(
      (pluginId && pluginIcons.isLoading(pluginId)) ||
      (iconUrl && catalogIcons.isLoading(iconUrl)) ||
      (statusPending() && !pluginId && !iconUrl),
    );
  });

  const statusLabel = computed(() => {
    const progress = installProgress();
    if (progress && progress.finishedAt === undefined) {
      const activity =
        progress.activities.findLast((step) => step.status === "started") ??
        progress.activities.at(-1);
      return activity
        ? t(`pluginsPage.installProgress.${activity.stage}.${activity.status}`)
        : t("chat.clawhub.installing");
    }
    if (progress?.failure) {
      return progress.retry?.kind === "install"
        ? t("chat.clawhub.installFailed")
        : progress.failure.title;
    }
    if (authorizing()) {
      return t("chat.clawhub.connecting");
    }
    if (authFailure()) {
      const outcome = mcpLogin.outcome();
      return t(
        outcome === "cancelled"
          ? "chat.clawhub.connectionCancelled"
          : outcome === "expired"
            ? "chat.clawhub.connectionExpired"
            : "chat.clawhub.connectionFailed",
      );
    }
    const result = status();
    if (!result) {
      return t("chat.clawhub.statusUnavailable");
    }
    if (!result.installed) {
      return t(
        result.canInstall
          ? "chat.clawhub.readyToInstall"
          : result.restricted
            ? "chat.clawhub.permissionRequired"
            : "chat.clawhub.unavailable",
      );
    }
    return t(
      result.disabled
        ? "chat.clawhub.disabled"
        : signedInPluginId(result)
          ? "chat.clawhub.connected"
          : "pluginsPage.installed",
    );
  });

  const primaryLabel = computed((): string | undefined => {
    if (installing()) {
      return t("chat.clawhub.installing");
    }
    if (authorizing()) {
      return t("common.cancel");
    }
    if (authFailure()) {
      return t("common.retry");
    }
    const progress = installProgress();
    if (progress?.failure) {
      return t(progress.retry?.kind === "install" ? "common.retry" : "chat.clawhub.manage");
    }
    if (readFailed() || !online()) {
      return t("common.retry");
    }
    const result = status();
    if (result?.preview && result.installed) {
      return t("common.continue");
    }
    if (signedInPluginId(result)) {
      return t("pluginsPage.detailSettings");
    }
    if (result?.installed) {
      return t(
        result.connection === "sign-in" && !result.disabled
          ? "chat.clawhub.signIn"
          : "chat.clawhub.manage",
      );
    }
    return result?.canInstall ? t("pluginsPage.install") : undefined;
  });

  function connect(): void {
    const server = pendingAccount();
    if (server) {
      void (authFailure() ? mcpLogin.retry(server.serverName) : mcpLogin.start(server.serverName));
    }
  }

  async function install(request: PluginInstallRequest): Promise<void> {
    const scope = connection.capture();
    const { recommendation, sessionKey, agentId } = inputs();
    if (!scope || !recommendation || installAdmission) {
      return;
    }
    installAdmission = true;
    const review = await installPluginFromChatCard(
      context,
      scope.client,
      sessionKey ? { ...request, sessionKey, agentId } : request,
      recommendation.id,
    );
    installAdmission = false;
    if (review && connection.isCurrent(scope)) {
      options.openListing();
    }
  }

  /** The first use of a card that has not asked the gateway yet. */
  function select(result: CardStatus): void {
    if (selection) {
      return;
    }
    const { sessionKey, agentId } = inputs();
    selection = {
      id: result.id,
      sessionKey,
      agentId,
      intent: result.installed ? "manage" : "install",
    };
    if (cards) {
      const selected = selectedCards.get(cards) ?? new Set();
      selectedCards.set(cards, selected);
      selected.add(JSON.stringify([sessionKey, agentId, result.id]));
    }
    load(true);
  }

  /** Does what the button says. */
  function runPrimary(result = untracked(status)): void {
    // A status that is about to be replaced decides nothing.
    if (!active || untracked(installing) || (result && result !== admittedStatus)) {
      return;
    }
    // The second click of a double click comes before the button is gone.
    if (!result && untracked(primaryLabel) === undefined) {
      return;
    }
    if (untracked(authorizing)) {
      mcpLogin.dialog.viewProps().onCancel();
      return;
    }
    if (untracked(authFailure)) {
      connect();
      return;
    }
    const progress = untracked(installProgress);
    const connected = context.gateway.snapshot.phase === "connected";
    const retryInstall = progress?.retry?.kind === "install";
    if (result?.preview && connected && (!progress?.failure || retryInstall)) {
      select(result);
      return;
    }
    if (result?.install && connected && (!progress || retryInstall)) {
      void install(result.install);
      return;
    }
    if (progress?.failure) {
      options.openListing(retryInstall);
      return;
    }
    if (untracked(readFailed) || !connected) {
      if (!connected) {
        context.gateway.connect();
      }
      load(true);
      return;
    }
    const pluginId = signedInPluginId(result);
    if (pluginId) {
      context.navigate("plugin-settings", {
        pathname: pathForPluginSettings(pluginId, context.basePath),
        search: "?view=settings",
      });
    } else if (result?.installed && result.connection === "sign-in" && !result.disabled) {
      connect();
    } else {
      options.openListing(!result?.installed && result?.canInstall === true);
    }
  }

  const failed = computed(() => Boolean(installProgress()?.failure));
  return {
    card,
    status,
    icon,
    iconPending,
    online,
    /** The status is on its way and nothing else is more important to say. */
    checking: computed(
      () =>
        statusPending() && !installing() && !authorizing() && !authFailure() && !failed(),
    ),
    busy: computed(() => statusPending() || iconPending() || installing() || authorizing()),
    working: computed(() => (installing() || authorizing()) && !status()?.disabled),
    /** A tick in front of the status. */
    settled: computed(() => {
      const result = status();
      return Boolean(
        result?.kind === "plugin" &&
        result.installed &&
        !result.disabled &&
        !installing() &&
        !authorizing() &&
        !authFailure() &&
        !failed(),
      );
    }),
    statusLabel,
    authorizing,
    authorizationUrl,
    interactiveAuth,
    login: mcpLogin.dialog,
    /** Why the last cancel of the sign-in did not end it. */
    cancellationNotice: computed(() => mcpLogin.dialog.viewProps().cancellationNotice),
    primary: computed(() => {
      const label = primaryLabel();
      if (label === undefined) {
        return undefined;
      }
      const result = status();
      const signIn = result?.connection === "sign-in";
      return {
        label,
        emphasis: !authorizationUrl(),
        disabled: installing() || (authorizing() && mcpLogin.dialog.cancelling),
        install: !installing() && !failed() && result?.canInstall === true,
        installing: installing(),
        signIn: signIn && !result.disabled,
        retry:
          readFailed() ||
          !online() ||
          authFailure() ||
          installProgress()?.retry?.kind === "install",
        manage: result?.installed === true && !signIn,
      };
    }),
    /** Call it when the inputs changed. */
    load,
    /** Shares what is known about plugins with the other cards of the transcript. */
    share: () => cards?.watch(installations),
    runPrimary: () => runPrimary(),
    imageLoaded: (src: string) => loadedImage.set(src),
    imageFailed: (src: string) => failedImages.update((failures) => new Set(failures).add(src)),
  };
}
