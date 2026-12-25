import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { RunFailureNotice } from "@openclaw-src/shared/run-failure-notice.js";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { pathForPluginSettings } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { isArchiveHeld, undoHeldArchive } from "@ui/components/session-archive-hold.ts";
import { t } from "@ui/i18n/index.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerSessionOrganizationSharedEnglish } from "@ui/i18n/locales/en-session-organization-shared.ts";
import { boardProviderCacheKey } from "@ui/lib/board/provider.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import {
  readSessionMethodAccess,
  type SessionMethodAccess,
} from "@ui/lib/session-method-access.ts";
import { scopedAgentParamsForSession, visibleSessionMatches } from "@ui/lib/sessions/navigation.ts";
import { resolveSessionCreateParams } from "@ui/lib/sessions/session-create-params.ts";
import {
  isSubagentSessionKey,
  parseAgentSessionKey,
  resolveAgentIdFromSessionKey,
  resolveUiSessionNavigationParentKey,
} from "@ui/lib/sessions/session-key.ts";
import { cloneChatAttachmentsForIndependentOwner } from "@ui/pages/chat/attachment-payload-store.ts";
import { canContinueBillingFailure } from "@ui/pages/chat/chat-billing-recovery.ts";
import { readFailedReply } from "@ui/pages/chat/chat-failed-reply-loader.ts";
import { isExpiredIncognitoSession, setChatError } from "@ui/pages/chat/chat-history-state.ts";
import { createChatModelSetupBanner } from "@ui/pages/chat/chat-model-setup.ts";
import type { bindChatPaneRunRecovery } from "@ui/pages/chat/chat-pane-run-recovery.ts";
import { beginChatSending } from "@ui/pages/chat/chat-send-state.ts";
import {
  canCreateChatSession,
  resolveChatAgentId,
  selectedChatSessionRow,
} from "@ui/pages/chat/chat-state-route.ts";
import { hasDirectSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import type { ChatComposerDisabledBanner } from "@ui/pages/chat/components/chat-composer-types.ts";
import { canOpenModelProviderSettings } from "@ui/pages/model-providers/settings-action-access.ts";
import { pluginDetailLocation } from "@ui/pages/plugins/detail-tabs.ts";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { ChatPaneInputSignals } from "../../../chat/contracts/chat-pane";
import type { PaneCatalog } from "./pane-catalog";
import type { PaneConnection } from "./pane-connection";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

registerSessionNavigationEnglish();
registerSessionOrganizationSharedEnglish();

/** Why the composer of a catalog session cannot be used, with where to change it. */
export type PaneCatalogReason = {
  readonly text: string;
  readonly action?: {
    readonly label: string;
    readonly href: string;
    readonly onNavigate: () => void;
  };
};

/** Shown in place of the composer (`composer-replacement`), or above it. */
export type PaneDisabledBanner = ChatComposerDisabledBanner;

export type PaneRunRecoveryOptions = Omit<
  Parameters<typeof bindChatPaneRunRecovery>[2],
  "isCurrent" | "canContinue" | "readConfirmedModel"
> & {
  isCurrentAgent: () => boolean;
  sessionId?: string;
};

/** New sessions, continuing one of a catalog, and why a session cannot be written to. */
export interface PaneSessionCreation {
  /** Resolves to whether the session was opened. */
  create(harnessUpdateSummary?: string): Promise<boolean>;
  /** Sends the draft in a new session that goes on where the catalog session ended. */
  continueCatalog(): Promise<void>;
  /** Asks before a conversation with a dashboard is cleared. */
  confirmReset(): Promise<boolean>;
  /** Set while that question is open. */
  readonly resetConfirmation: Signal<{ onResolve(confirmed: boolean): void } | null>;
  cancelResetConfirmation(): void;

  readonly catalogReason: Signal<PaneCatalogReason | null>;
  disabledBanner(params: {
    selectedSession: GatewaySessionRow | undefined;
    /** From the row, or from the cache until the row is there. */
    archived: boolean;
    unarchiveAccess: SessionMethodAccess;
    unarchivePending: boolean;
    onModelSetup?: () => void;
  }): PaneDisabledBanner | undefined;
  /** What the reader can do about a failed run. */
  runRecovery(options: PaneRunRecoveryOptions): Partial<
    ReturnType<typeof bindChatPaneRunRecovery>
  > & {
    hasFreeTierFailureRecovery(notice: RunFailureNotice): boolean;
  };
}

/** Port of ui/src/pages/chat/chat-pane-session-creation.ts and of its reset confirmation. */
export function createPaneSessionCreation(options: {
  context: ApplicationContext;
  inputs: Pick<ChatPaneInputSignals, "paneId" | "subagentReader" | "onPaneSessionChange">;
  state: PaneState;
  connection: PaneConnection;
  catalog: PaneCatalog;
  facts: PaneSessionFacts;
  panels: Pick<PanePanels, "resolveBoardView" | "resolveBoardConversation">;
}): PaneSessionCreation {
  const { context, inputs, connection, catalog, facts, panels } = options;
  const { host, live, alive, presented } = options.state;
  const creating = signal<"incognito" | "harness-update" | null>(null);
  const reset = signal<{
    readonly scopeKey: string;
    readonly promise: Promise<boolean>;
    readonly resolve: (confirmed: boolean) => void;
  } | null>(null);
  let continuation: object | null = null;

  const openSession = (sessionKey: string) =>
    untracked(() => inputs.onPaneSessionChange()?.(inputs.paneId(), sessionKey));
  const boardScopeKey = () => boardProviderCacheKey(panels.resolveBoardConversation());

  const settleReset = (confirmed: boolean) => {
    const pending = untracked(reset);
    reset.set(null);
    pending?.resolve(confirmed);
  };
  const confirmReset = (): Promise<boolean> => {
    const scopeKey = boardScopeKey();
    if (reset()?.scopeKey !== scopeKey) {
      settleReset(false);
    }
    if (!panels.resolveBoardView().hasBoard) {
      return Promise.resolve(true);
    }
    let pending = reset();
    if (!pending) {
      pending = { scopeKey, ...Promise.withResolvers<boolean>() };
      reset.set(pending);
    }
    return pending.promise;
  };
  effect(() => {
    const pending = reset();
    if (pending && (!presented() || pending.scopeKey !== boardScopeKey())) {
      untracked(() => settleReset(false));
    }
  });
  inject(DestroyRef).onDestroy(() => settleReset(false));

  const create = async (harnessUpdateSummary?: string): Promise<boolean> => {
    const { client } = host;
    const { sessions } = context;
    if (!alive() || !client || !host.connected || creating()) {
      return false;
    }
    const previousSessionKey = host.sessionKey;
    const expiredIncognito = isExpiredIncognitoSession(host);
    const preservesBoard =
      harnessUpdateSummary === undefined && !expiredIncognito && panels.resolveBoardView().hasBoard;
    const agentId =
      scopedAgentParamsForSession(host, previousSessionKey).agentId ??
      resolveAgentIdFromSessionKey(previousSessionKey);
    const createParams = {
      ...(expiredIncognito
        ? { incognito: true as const }
        : { currentSessionKey: previousSessionKey }),
      agentId,
    };
    const requestParams = {
      ...resolveSessionCreateParams(expiredIncognito ? undefined : previousSessionKey, agentId),
      ...(expiredIncognito ? { incognito: true } : {}),
    };
    const readCreateAccess = () =>
      readSessionMethodAccess(context.gateway.snapshot, {
        method: preservesBoard ? "sessions.reset" : "sessions.create",
        ...(preservesBoard
          ? { requiredScope: "operator.admin" as const }
          : { params: requestParams, sessionScope: true }),
      });
    const refusal = !canCreateChatSession(host)
      ? t("chat.sendErrors.newSessionBusy")
      : host.sessionsLoading
        ? t("chat.sendErrors.newSessionLoading")
        : readCreateAccess();
    if (typeof refusal === "string" || !refusal.allowed) {
      setChatError(host, typeof refusal === "string" ? refusal : refusal.reason);
      return false;
    }
    const scope = {
      context,
      state: host,
      client,
      generation: connection.connectionGeneration(),
    };
    const isCurrent = () =>
      untracked(() => connection.isConnectionScopeCurrent(scope) && context.sessions === sessions);
    creating.set(
      expiredIncognito ? "incognito" : harnessUpdateSummary === undefined ? null : "harness-update",
    );
    const abort = connection.mutationSignal();
    try {
      const { createCapturedChatSession } = await retryControlUiImport(
        () => import("@ui/pages/chat/chat-pane-session-operations.runtime.ts"),
      );
      return await createCapturedChatSession({
        state: host,
        context,
        sessions,
        previousSessionKey,
        expiredIncognito,
        preservesBoard,
        createParams,
        harnessUpdateSummary,
        readCreateAccess,
        signal: abort,
        isCurrent,
        paneId: untracked(inputs.paneId),
        confirmReset: () => untracked(confirmReset),
        onSessionChange: openSession,
      });
    } catch (error) {
      if (isCurrent() && host.sessionKey === previousSessionKey) {
        setChatError(host, formatUiError(error));
      }
      return false;
    } finally {
      creating.set(null);
    }
  };

  const continueCatalog = async (): Promise<void> => {
    const scope = connection.captureConnectionScope();
    const key = catalog.key();
    const { catalogSession } = catalog.history;
    const draft = host.chatMessage.trim();
    if (!scope || !key || !catalogSession?.canContinue) {
      return;
    }
    const attachments = cloneChatAttachmentsForIndependentOwner(host.chatAttachments);
    if (!draft && attachments.length === 0) {
      return;
    }
    const { sessionKey } = host;
    const agentId = resolveChatAgentId(host);
    const generation = catalog.generation();
    const { sourceHomeId } = catalogSession;
    const current = (continuation = {});
    const isCurrent = () =>
      untracked(
        () =>
          continuation === current &&
          connection.isConnectionScopeCurrent(scope) &&
          catalog.generation() === generation &&
          host.sessionKey === sessionKey &&
          resolveChatAgentId(host) === agentId,
      );
    const finishSending = beginChatSending(host, (selection) =>
      visibleSessionMatches(selection, sessionKey, agentId),
    );
    try {
      const { continueCapturedCatalogSession } = await retryControlUiImport(
        () => import("@ui/pages/chat/chat-pane-catalog-continuation.runtime.ts"),
      );
      await continueCapturedCatalogSession({
        state: host,
        client: scope.client,
        context,
        paneId: untracked(inputs.paneId),
        key: { ...key, ...(sourceHomeId ? { sourceHomeId } : {}) },
        agentId,
        attachments,
        draft,
        isCurrent,
        onSessionChange: openSession,
      });
    } catch (error) {
      if (isCurrent()) {
        host.lastError = formatUiError(error);
      }
    } finally {
      if (continuation === current) {
        continuation = null;
      }
      finishSending();
    }
  };

  const restoreArchived = async (sessionKey: string, expectedSessionId: string) => {
    const scope = connection.captureConnectionScope();
    if (!scope || host.sessionKey !== sessionKey) {
      return;
    }
    const access = readSessionMethodAccess(context.gateway.snapshot, {
      method: "sessions.patch",
      params: { key: sessionKey, archived: false },
      sessionScope: true,
      session: selectedChatSessionRow(host),
    });
    if (!access.allowed) {
      host.setRecoverableChatError(access.reason);
      return;
    }
    let failure: unknown = null;
    try {
      const patched = await scope.sessions.patch(
        sessionKey,
        { archived: false },
        {
          agentId: parseAgentSessionKey(sessionKey)?.agentId ?? resolveChatAgentId(host),
          expectedSessionId,
        },
      );
      failure = patched ? null : scope.sessions.state.error;
    } catch (error) {
      failure = error;
    }
    if (
      failure &&
      untracked(() => connection.isConnectionScopeCurrent(scope)) &&
      host.sessionKey === sessionKey
    ) {
      host.setRecoverableChatError(formatUiError(failure), failure);
    }
  };

  const catalogReason = computed((): PaneCatalogReason | null => {
    const key = catalog.key();
    const { catalogHost, catalogLoading, catalogSession } = catalog.history;
    if (!key || catalogLoading || catalogSession?.canContinue === true) {
      return null;
    }
    if (catalogHost?.kind === "node") {
      return { text: t("chat.catalog.remoteViewOnly") };
    }
    if (catalogSession?.continuationUnavailableReasonCode === "source-handoff-required") {
      return { text: t("chat.catalog.sourceHandoffRequired") };
    }
    if (catalogSession?.continuationUnavailableReason) {
      return { text: catalogSession.continuationUnavailableReason };
    }
    if (key.catalogId !== "codex" || catalogSession?.canArchive !== true) {
      return { text: t("chat.catalog.unsupportedViewOnly") };
    }
    const location = pluginDetailLocation(
      { pathname: pathForPluginSettings("codex", context.basePath), search: "" },
      true,
    );
    return {
      text: t("chat.codexSupervisionDisabled"),
      action: {
        label: t("chat.openCodexSettings"),
        href: `${location.pathname}${location.search}`,
        onNavigate: () => context.navigate("plugin-settings", location),
      },
    };
  });

  const disabledBanner: PaneSessionCreation["disabledBanner"] = (params) => {
    const { selectedSession: session } = params;
    const { sessionKey } = host;
    if (session?.classification === "subagent" || isSubagentSessionKey(sessionKey)) {
      const parentKey = resolveUiSessionNavigationParentKey(session);
      return {
        kind: "composer-replacement",
        presentation: inputs.subagentReader() ? "hidden" : "compact",
        icon: "eye",
        title: t("chat.subagentViewOnly"),
        text: t("chat.subagentSessionDisabled", {
          parent: live.parentSession()?.title ?? t("chat.parentSession"),
        }),
        tone: "neutral",
        actionLabel: t("chat.openParentSession"),
        disabledReason: parentKey ? undefined : t("chat.parentSessionUnavailable"),
        onAction: () => {
          if (parentKey) {
            openSession(parentKey);
          }
        },
      };
    }
    if (catalogReason()) {
      return undefined;
    }
    if (isExpiredIncognitoSession(host)) {
      const access = readSessionMethodAccess(facts.gateway(), {
        method: "sessions.create",
        params: {
          incognito: true,
          agentId:
            scopedAgentParamsForSession(host, sessionKey).agentId ??
            resolveAgentIdFromSessionKey(sessionKey),
        },
      });
      return {
        kind: "composer-replacement",
        title: t("chat.incognitoExpiredTitle"),
        text: t("chat.incognitoExpiredBody"),
        tone: "neutral",
        actionLabel: t("chat.newIncognitoSession"),
        busy: creating() === "incognito",
        disabledReason: access.allowed ? undefined : access.reason,
        onAction: () => void untracked(create),
      };
    }
    const archivedNotice = {
      kind: "composer-replacement",
      text: t("chat.archivedSessionDisabled"),
      icon: "archive",
      actionLabel: t("common.unarchive"),
    } as const;
    const archiveKey = session?.key ?? sessionKey;
    if (context.sessions.archiveVisibility(archiveKey) === "pending") {
      return {
        ...archivedNotice,
        busy: !isArchiveHeld(archiveKey),
        onAction: () => undoHeldArchive(archiveKey),
      };
    }
    if (params.archived) {
      const sessionId = session?.sessionId?.trim();
      const { unarchiveAccess: access } = params;
      return {
        ...archivedNotice,
        actionPending: params.unarchivePending,
        disabledReason: !sessionId
          ? t("sessionsView.lifecycleIdentityRequired")
          : access.allowed
            ? undefined
            : access.reason,
        onAction: () => {
          if (sessionId && access.allowed) {
            void untracked(() => restoreArchived(sessionKey, sessionId));
          }
        },
      };
    }
    return params.onModelSetup ? createChatModelSetupBanner(params.onModelSetup) : undefined;
  };

  const runRecovery: PaneSessionCreation["runRecovery"] = (request) => {
    const selected = () => selectedChatSessionRow(host);
    const isCurrent = () =>
      request.isCurrentAgent() &&
      !hasDirectSessionRun(host) &&
      selected()?.sessionId === request.sessionId;
    const readConfirmedModel = () =>
      host.chatModelSwitchPromises[host.sessionKey] || untracked(facts.cachedSessionStatePending)
        ? undefined
        : selected();
    const canContinue = () => {
      const row = selected();
      return (
        !untracked(facts.archived) &&
        row?.sharingRole !== "viewer" &&
        !row?.sendDisabledReason &&
        !row?.providerReview &&
        context.placementStartup.get(host.sessionKey) === null &&
        readSessionMethodAccess(context.gateway.snapshot, {
          method: "chat.send",
          requiredScope: "operator.write",
          sessionScope: true,
          session: row,
        }).allowed
      );
    };
    return {
      ...readFailedReply()?.bindChatPaneRunRecovery(
        host,
        context,
        { ...request, isCurrent, canContinue, readConfirmedModel },
        request.canSend && !creating()
          ? (summary: string) => untracked(() => create(summary))
          : undefined,
      ),
      hasFreeTierFailureRecovery: (notice) =>
        Boolean(
          request.openFailureModelPicker ||
          (isCurrent() &&
            !host.chatRunId &&
            host.chatStream == null &&
            ((request.modelSettingsAgentId &&
              canOpenModelProviderSettings(context.gateway.snapshot)) ||
              (request.canSend &&
                request.canRetry !== false &&
                canContinueBillingFailure(notice, readConfirmedModel()) &&
                canContinue()))),
        ),
    };
  };

  return {
    create: (summary) => untracked(() => create(summary)),
    continueCatalog: () => untracked(continueCatalog),
    confirmReset: () => untracked(confirmReset),
    resetConfirmation: computed(() => (reset() ? { onResolve: settleReset } : null)),
    cancelResetConfirmation: () => settleReset(false),
    catalogReason,
    disabledBanner,
    runRecovery,
  };
}
