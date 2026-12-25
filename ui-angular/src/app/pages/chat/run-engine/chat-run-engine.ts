import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { SessionBranch } from "@ui/api/types.ts";
import { invitedSessionAccess } from "@ui/app/operator-access.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayCapabilityAdvertised } from "@ui/lib/gateway-methods.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { isSubagentSessionKey, parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import {
  captureChatHistoryView,
  restoreChatEditorDraft,
  rewindChatHistory,
  switchChatHistoryBranch,
} from "@ui/pages/chat/chat-history-actions.ts";
import {
  displayedChatSessionBranches,
  getChatBranchesQueryState,
  loadChatBranches,
} from "@ui/pages/chat/chat-history-branches.ts";
import { clearChatHistory } from "@ui/pages/chat/chat-history-clear.runtime.ts";
import type { ObservedChatHistoryResult } from "@ui/pages/chat/chat-history-snapshot.ts";
import {
  chatHistoryRequests,
  getAcceptedChatHistorySession,
  getChatHistoryLoadState,
  invalidateChatInputHistory,
  isChatHistoryRetrying,
  isInitialChatHistoryUnavailable,
  retireChatHistoryRead,
  retireInitialChatSnapshot,
  setChatError,
  type ChatBranchesQueryState,
} from "@ui/pages/chat/chat-history-state.ts";
import {
  disposeSelectedSessionMessageSubscription,
  syncSelectedSessionMessageSubscription,
} from "@ui/pages/chat/chat-history-subscription.ts";
import { loadChatHistory, resumePendingChatHistoryLoad } from "@ui/pages/chat/chat-history.ts";
import { SessionParticipationTracker } from "@ui/pages/chat/chat-pane-state.ts";
import { checkQuietRunHistory, type QuietRunProbe } from "@ui/pages/chat/chat-quiet-run.runtime.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { readChatSessionActionAccess } from "@ui/pages/chat/chat-session-action-access.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { refreshPageChat } from "@ui/pages/chat/chat-state-refresh.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { hasAbortableSessionRun } from "@ui/pages/chat/run-lifecycle.ts";
import { persistChatComposerState } from "@ui/pages/chat/composer-draft-storage.ts";
import { resetToolStream } from "@ui/pages/chat/tool-stream-state.ts";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { storeSignal } from "../../../core/state/store-signal";
import type { ChatSessionActionAccess } from "../platform";
import {
  readChatHistoryView,
  sameChatHistoryView,
  trackChatHistoryFields,
  type ChatHistoryView,
} from "./chat-history-view";
import { createChatRunView, trackChatRunFields, type ChatRunView } from "./chat-run-view";
import {
  captureStopTarget,
  ownsStopTarget,
  sameStopTarget,
  type ChatStopTarget,
} from "./chat-stop-target";
import { createOlderHistory, type CatalogOlderHistory, type OlderHistory } from "./older-history";

registerChatSessionEnglish();

const QUIET_RUN_POLL_MS = 5_000;

export type ChatHistoryLoadOptions = NonNullable<Parameters<typeof loadChatHistory>[1]>;
export type ChatHistoryRead = Promise<ObservedChatHistoryResult | undefined>;
export type ChatResetOutcome = Awaited<ReturnType<typeof clearChatHistory>>;
export type ChatErrors = Readonly<ReturnType<ChatPageHost["readErrors"]>>;
export type ChatForkDraft = {
  draft: string;
  attachments: ChatAttachment[];
  editorAttachmentsIncomplete?: boolean;
};

/** What the engine needs from the pane that owns it. */
export type ChatRunEngineOptions = {
  paneId: string;
  host: ChatPageHost;
  /** What the snapshot cache knows about the session until the gateway reports it. */
  cachedSession?: () => ChatSessionStateSnapshot | undefined;
  /** The composer's running attachment reads; a rewind replaces what they would add to. */
  attachmentReads: Parameters<typeof rewindChatHistory>[2];
  /** False while the pane is hidden or its first reads are still deferred. */
  readsReady: () => boolean;
  /** Opens the forked session in this pane. False means the pane refused. */
  openSession: (sessionKey: string) => boolean | void;
  /** Gives the forked draft to the pane that opens that session. */
  handOffDraft: (sessionKey: string, draft: ChatForkDraft) => void;
  /** An action was refused; `reason` is ready to show. */
  onDenied: (reason: string) => void;
  /** A rewind could not bring back every attachment. */
  onIncompleteRestore?: () => void;
  /** Runs during refresh(), before the reads: reconcile approvals that a run waits for. */
  beforeRefresh?: () => void;
  onOlderReadsRetired?: () => void;
  /** Transcripts of an agent's own session catalog, which this engine does not load. */
  catalog?: CatalogOlderHistory & { reload(): void };
};

export type ChatRunEngine = ChatRunView & {
  /** Why a send, an action or a load failed. The page state reports errors to one listener: this. */
  readonly errors: Signal<ChatErrors>;
  readonly load: Signal<ChatHistoryView>;
  /** The first transcript is not there yet, so sending has to wait. */
  readonly initialHistoryUnavailable: Signal<boolean>;
  /** The gateway asked to wait; the read or the subscription is being retried. */
  readonly retrying: Signal<boolean>;
  readonly older: OlderHistory;
  readonly branches: Signal<readonly SessionBranch[]>;
  readonly branchQuery: Signal<ChatBranchesQueryState>;
  readonly access: Signal<ChatSessionActionAccess>;
  readonly canRewind: Signal<boolean>;
  /** This user may only read. Keeps the last known answer while the session list reloads. */
  readonly participationBlocked: Signal<boolean>;
  /** Null when there is nothing this user may stop. */
  readonly stopTarget: Signal<ChatStopTarget | null>;

  loadHistory(options?: ChatHistoryLoadOptions): ChatHistoryRead;
  /**
   * Reload or Retry, with the metadata of the session. `replaceSession` is for a session that was
   * replaced under the same key.
   */
  refresh(options?: { replaceSession?: boolean }): ChatHistoryRead | undefined;
  /** Live events of the selected session; resolves to whether they are admitted. */
  subscribe(options?: { force?: boolean }): Promise<boolean>;
  /** Stops reads while the pane is hidden. resume() starts them again. */
  suspend(): void;
  /**
   * Continues a read that waited, or reads again when a run went on or ended while the pane was
   * hidden. Resolves to whether that read committed; undefined when there was nothing to read.
   */
  resume(): Promise<boolean> | undefined;
  /** Drops reads, for example before the pane shows another conversation. */
  retire(): void;
  /** Re-reads history when a run has been silent for a while. Also polled every 5 seconds. */
  checkQuietRun(): Promise<void>;

  loadBranches(options?: { retry?: boolean }): Promise<void>;
  switchBranch(leafEntryId: string): Promise<boolean>;
  rewind(entryId: string): Promise<boolean>;
  /** Resolves to whether the fork was opened. */
  fork(entryId: string): Promise<boolean>;
  /** Clears the conversation. The caller confirms first. */
  reset(): Promise<ChatResetOutcome>;
  /** Does nothing when the run or session is no longer the one the reader saw. */
  stop(target: ChatStopTarget): Promise<void>;
};

/**
 * Runs, streaming and history of one pane. State stays in the pane's `ChatPageHost` and is
 * changed by the unchanged ui/src functions; this only exposes it as signals and guards the
 * actions. Create it once per host, in the pane's injection context.
 */
export function createChatRunEngine(options: ChatRunEngineOptions): ChatRunEngine {
  const { host, catalog } = options;
  const gateway = inject(GatewayService);
  const view = createChatRunView(host);
  trackChatRunFields(host);
  trackChatHistoryFields(host);
  let destroyed = false;
  let quietRun: QuietRunProbe | undefined;

  const recoveryRevision = signal(0);
  const previousRecoveryChanged = host.historyRecoveryChanged;
  const historyRecoveryChanged = () => {
    recoveryRevision.update((value) => value + 1);
    previousRecoveryChanged?.();
  };
  host.historyRecoveryChanged = historyRecoveryChanged;

  // Slash commands and Stop reload the transcript through the page state.
  host.refreshCurrentChat ??= () =>
    refreshPageChat(host, {
      historyLoad: loadChatHistory(host, { supersedeInFlight: true, fresh: true }),
    });

  const older = createOlderHistory({
    paneId: options.paneId,
    host,
    catalog,
    onRetired: options.onOlderReadsRetired,
  });

  const readStopScope = (): "session" | undefined => {
    const invited = invitedSessionAccess(selectedChatSessionRow(host)) === "send";
    return invited ||
      isSubagentSessionKey(host.sessionKey) ||
      !isGatewayCapabilityAdvertised(gateway.snapshot(), "session-abort-keeps-queue")
      ? undefined
      : "session";
  };
  const readAccess = (): ChatSessionActionAccess => {
    const snapshot = gateway.snapshot();
    const runId = host.chatRunId ?? null;
    const access = readChatSessionActionAccess(snapshot, Boolean(runId) && !readStopScope(), {
      session: selectedChatSessionRow(host),
      runId,
    });
    const recoveryScope = snapshot.hello?.auth?.recoveryScope ?? host.client?.recoveryScope;
    // A stop pressed offline is kept and replayed after the reconnect.
    if (
      snapshot.client &&
      runId &&
      recoveryScope &&
      !access.abort.allowed &&
      access.abort.cause === "disconnected"
    ) {
      return { ...access, abort: { allowed: true, requiredScope: "operator.write" } };
    }
    return access;
  };
  const requireAccess = (action: keyof ChatSessionActionAccess): boolean => {
    const access = untracked(readAccess)[action];
    if (!access.allowed) {
      options.onDenied(access.reason);
    }
    return access.allowed;
  };

  const isCatalog = () => parseCatalogSessionKey(host.sessionKey) !== null;

  const participation = new SessionParticipationTracker();
  let participationEpoch = host.connectionEpoch;
  const participationBlocked = computed(() => {
    // What one connection reported must not restrict the next.
    if (participationEpoch !== host.connectionEpoch) {
      participationEpoch = host.connectionEpoch;
      participation.reset();
    }
    return participation.resolve({
      catalog: isCatalog(),
      listLoading: host.sessionsLoading,
      sessionKey: `${resolveChatAgentId(host) ?? ""}\0${host.sessionKey}`,
      session: options.cachedSession?.() ?? selectedChatSessionRow(host),
    });
  });
  // The tracker remembers only what it is asked about, so ask even when nothing shows the answer.
  effect(() => void participationBlocked());

  /** An invited sender may stop only the pane's own run. */
  const stopsOwnRunOnly = () => invitedSessionAccess(selectedChatSessionRow(host)) === "send";
  const stopTarget = computed(
    (): ChatStopTarget | null =>
      !participationBlocked() &&
      readAccess().abort.allowed &&
      (host.chatRunId ||
        (!stopsOwnRunOnly() &&
          (options.cachedSession?.()?.runActive ?? hasAbortableSessionRun(host))))
        ? captureStopTarget(host, gateway.snapshot())
        : null,
    {
      equal: (left, right) =>
        left === right || (left !== null && right !== null && sameStopTarget(left, right)),
    },
  );

  const retireReads = (resume: boolean) => {
    retireChatHistoryRead(host, resume);
    older.retire();
  };

  /** The transcript may lack what a run wrote while nothing was read. */
  const missedRun = () => {
    if (!host.connected || isCatalog()) {
      return false;
    }
    const row = selectedChatSessionRow(host);
    return Boolean(
      host.chatRunId ||
      row?.hasActiveRun ||
      (row?.lastRunId && row.lastRunId !== getAcceptedChatHistorySession(host)?.lastRunId),
    );
  };

  const checkQuietRun = async () => {
    if (destroyed || !host.chatRunId || !options.readsReady() || isCatalog()) {
      quietRun = undefined;
      return;
    }
    const probe = (quietRun ??= {});
    const { sessionKey } = host;
    await checkQuietRunHistory(
      probe,
      host,
      host.sessions,
      () =>
        !destroyed && quietRun === probe && host.sessionKey === sessionKey && options.readsReady(),
    );
  };
  createVisiblePoll(QUIET_RUN_POLL_MS, () => void checkQuietRun()).start();

  const loadHistory = (loadOptions?: ChatHistoryLoadOptions) =>
    untracked(() => loadChatHistory(host, loadOptions));

  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    retireReads(false);
    retireInitialChatSnapshot(host);
    disposeSelectedSessionMessageSubscription(host);
    resetToolStream(host);
    chatRunPresentation(host).cancelFrame();
    if (host.historyRecoveryChanged === historyRecoveryChanged) {
      host.historyRecoveryChanged = previousRecoveryChanged;
    }
  });

  return {
    ...view,
    errors: storeSignal(
      { subscribe: (notify) => host.subscribeErrors(notify) },
      () => host.readErrors(),
      { equal: sameErrors },
    ),
    load: computed(() => readChatHistoryView(host), { equal: sameChatHistoryView }),
    initialHistoryUnavailable: computed(
      () => !isCatalog() && isInitialChatHistoryUnavailable(host),
    ),
    retrying: computed(() => {
      recoveryRevision();
      return isChatHistoryRetrying(host);
    }),
    older,
    branches: computed(() => displayedChatSessionBranches(host)),
    branchQuery: computed(() => getChatBranchesQueryState(host)),
    access: computed(readAccess),
    canRewind: computed(() => readAccess().rewind.allowed && !host.selectedChatSessionArchived),
    participationBlocked,
    stopTarget,

    loadHistory,

    refresh(refreshOptions) {
      return untracked(() => {
        if (isCatalog()) {
          catalog?.reload();
          return undefined;
        }
        const replaceSession = refreshOptions?.replaceSession;
        if (replaceSession) {
          invalidateChatInputHistory(host);
          host.chatRunError = null;
        }
        if (replaceSession || !host.chatRunId) {
          resetToolStream(host, { preserveStreamSegments: host.chatRunId !== null });
        }
        options.beforeRefresh?.();
        if (chatHistoryRequests(host).subscriptionError) {
          void syncSelectedSessionMessageSubscription(host, { force: true });
        }
        const load = getChatHistoryLoadState(host);
        const startup = load.phase === "failed" && load.startup;
        const read = loadChatHistory(host, {
          startup,
          supersedeInFlight: true,
          reconcileBeforeSend: replaceSession,
        });
        void refreshPageChat(host, {
          historyLoad: read,
          awaitHistory: true,
          scheduleScroll: false,
          startup,
        });
        return read;
      });
    },

    subscribe: (subscribeOptions) =>
      untracked(() => syncSelectedSessionMessageSubscription(host, subscribeOptions)),

    suspend: () => retireReads(true),
    retire: () => retireReads(false),

    resume() {
      return untracked(() => {
        const load = getChatHistoryLoadState(host);
        if (
          load.phase === "failed" &&
          load.retryable &&
          chatHistoryRequests(host).subscriptionError
        ) {
          void syncSelectedSessionMessageSubscription(host, { force: true });
        }
        const read =
          resumePendingChatHistoryLoad(host) ??
          (missedRun()
            ? loadChatHistory(host, { deferBranches: true, reconcileBeforeSend: true })
            : undefined);
        return read?.then(() => getChatHistoryLoadState(host).phase === "committed");
      });
    },

    checkQuietRun,

    loadBranches: (branchOptions) => untracked(() => loadChatBranches(host, branchOptions)),

    async switchBranch(leafEntryId) {
      return requireAccess("branchSwitch") && (await switchChatHistoryBranch(host, leafEntryId));
    },

    async rewind(entryId) {
      if (host.selectedChatSessionArchived || !requireAccess("rewind")) {
        return false;
      }
      return Boolean(
        await rewindChatHistory(
          host,
          entryId,
          options.attachmentReads,
          () => !destroyed && options.onIncompleteRestore?.(),
        ),
      );
    },

    async fork(entryId) {
      if (!requireAccess("fork") || !host.client || !host.connected) {
        return false;
      }
      const { sessionKey, agentParams, viewIsCurrent } = captureChatHistoryView(host);
      const isCurrent = () => !destroyed && viewIsCurrent();
      try {
        const result = await host.sessions.forkAtMessage(sessionKey, entryId, agentParams);
        if (!isCurrent() || options.openSession(result.sessionKey) === false) {
          return false;
        }
        const draft = restoreChatEditorDraft(result);
        persistChatComposerState(host, result.sessionKey, {
          agentId: parseAgentSessionKey(result.sessionKey)?.agentId,
          draft: draft.draft,
          mentions: [],
          replyTarget: null,
        });
        options.handOffDraft(result.sessionKey, draft);
        return true;
      } catch (error) {
        if (isCurrent()) {
          setChatError(host, formatUiError(error));
        }
        return false;
      }
    },

    async reset() {
      return requireAccess("reset") ? clearChatHistory(host) : "failed";
    },

    async stop(target) {
      const scope = untracked(() => {
        const owned = ownsStopTarget(host, gateway.snapshot(), target);
        return owned && requireAccess("abort") && (target.runId || !stopsOwnRunOnly())
          ? { scope: readStopScope() }
          : null;
      });
      if (scope) {
        await host.handleAbortChat({ preserveDraft: true, ...scope });
      }
    },
  };
}

function sameErrors(left: ChatErrors, right: ChatErrors): boolean {
  return (
    left.pausedError === right.pausedError &&
    left.lastError === right.lastError &&
    left.lastErrorDetail === right.lastErrorDetail &&
    left.chatError === right.chatError
  );
}
