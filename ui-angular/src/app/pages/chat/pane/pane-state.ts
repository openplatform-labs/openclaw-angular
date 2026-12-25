import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { getActiveConsumer } from "@angular/core/primitives/signals";
import { chatInputOwnerForContext } from "@ui/app/chat-input-owner.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { resolveSessionKey } from "@ui/lib/sessions/navigation.ts";
import {
  areUiSessionKeysEquivalent,
  parseAgentSessionKey,
  uiConversationMatches,
} from "@ui/lib/sessions/session-key.ts";
import { exportCurrentChat } from "@ui/pages/chat/chat-export.ts";
import {
  refreshChatBranches,
  retireChatBranchRequests,
} from "@ui/pages/chat/chat-history-branches.ts";
import { getChatHistoryLoadState } from "@ui/pages/chat/chat-history-state.ts";
import { syncSelectedSessionMessageSubscription } from "@ui/pages/chat/chat-history-subscription.ts";
import { loadChatHistory } from "@ui/pages/chat/chat-history.ts";
import { subscribeChatPaneSettings } from "@ui/pages/chat/chat-pane-startup-subscriptions.ts";
import { retirePullRequestRefreshes } from "@ui/pages/chat/chat-pull-request-refresh.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import {
  cancelChatModelRecovery,
  refreshCurrentChatSessionList,
} from "@ui/pages/chat/chat-session.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  applyChatAgentOwnerTransition,
  refreshChatMetadata,
} from "@ui/pages/chat/chat-state-refresh.ts";
import {
  clearSessionWorkspacePreviews,
  clearWorkspaceTimer,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import {
  admitInitialChatTurn,
  admitInitialTurnHandoff,
  readAcknowledgedInitialRun,
} from "@ui/pages/chat/initial-turn-handoff-admission.ts";
import { subscribeInitialTurnHandoff } from "@ui/pages/chat/initial-turn-handoff.ts";
import { reconcileWaitingApprovalsFromSnapshot } from "@ui/pages/chat/tool-stream-snapshot.ts";
import type { ChatPaneRunActivity } from "../../../chat/contracts/chat-pane";
import { createChatComposerState, type ChatComposerState } from "../composer-state";
import { createChatLiveEvents, type ChatLiveEvents, type ChatLiveHooks } from "../live-events";
import {
  createAngularRenderLifecycle,
  type AngularRenderLifecycle,
} from "../platform/render-lifecycle";
import {
  applyChatCacheSnapshot,
  readChatSessionSnapshot,
  resolveChatSnapshotKey,
} from "../platform/session-message-cache";
import { createChatRunEngine, type ChatErrors, type ChatRunEngine } from "../run-engine";
import { createChatSendEngine, type ChatOutboxView, type ChatSendActions } from "../send-engine";
import { createChatScrollState, followChatTranscript, type ChatScrollState } from "../thread-model";
import { createPageState } from "./page-state";
import { createPaneActivity } from "./pane-activity";
import { createPaneComposerOwner, type PaneComposerOwner } from "./pane-composer-owner";
import { invalidateImageLightbox } from "./pane-lightbox";
import { createPaneModels, type PaneModels } from "./pane-models";
import type { PaneStateOptions } from "./pane-options";
import { createPaneTalk, type PaneTalk } from "./pane-talk";

/**
 * What became of a new route key. "refused": it names another conversation, or none, or the pane
 * is destroyed. Nothing changed then; that conversation needs its own PaneState.
 */
export type PaneSessionChange = "unchanged" | "renamed" | "refused";

/**
 * The state of one mounted pane: the object that the ui/src modules share, and the engines that
 * work on it. It belongs to one conversation for its whole life. The page keeps a PaneState per
 * session and shows one of them, as ui/src does.
 */
export interface PaneState {
  readonly host: ChatPageHost;
  readonly run: ChatRunEngine;
  readonly live: ChatLiveEvents;
  readonly composer: ChatComposerState;
  readonly send: ChatSendActions;
  readonly outbox: ChatOutboxView;
  readonly scroll: ChatScrollState;
  readonly talk: PaneTalk;
  readonly models: PaneModels;
  /** Runs work after the next render of the pane. Waits while the pane is not presented. */
  readonly render: Pick<AngularRenderLifecycle<unknown>, "afterCommit" | "invalidate">;

  /** False once the pane is destroyed. Check it after every await. */
  alive(): boolean;
  readonly presented: Signal<boolean>;
  /** Selected, and its region (page or dock) owns the chat input. */
  readonly active: Signal<boolean>;
  readonly runActivity: Signal<ChatPaneRunActivity | null>;
  /** The composer holds an edit of a queued message, so the page must keep this pane. */
  readonly holdsQueuedEdit: Signal<boolean>;
  readonly attachments: Pick<
    PaneComposerOwner,
    "attachmentOwner" | "ensureAttachmentOwner" | "discardAttachments" | "keepAttachments"
  >;

  /**
   * Shows or hides the pane, in this call. A hidden pane keeps its run, transcript and draft, and
   * stops reading until it is shown or a new connection starts. Talk ends and previews close.
   */
  setPresented(presented: boolean): void;
  /** Call after `selected` or `inputRegion` changed. */
  selectionChanged(): void;
  /**
   * Call after the route key changed. Another name of the same conversation is adopted without
   * losing the run, the transcript or the draft.
   */
  openSession(routeKey: string): PaneSessionChange;
  /** False when the cache was written for another connection than the one shown. */
  ownsSnapshot(target: Parameters<typeof resolveChatSnapshotKey>[1]): boolean;
  /** Matches the approvals that the run waits for with those that are open. */
  reconcileApprovals(): void;
}

/**
 * Creates the state of a pane and connects it. Call it once, in the pane's injection context.
 * Destroying that context ends every read, subscription and media stream, saves the draft, and
 * keeps the staged files for the next pane of the session.
 *
 * Port of the inheritance chain of ui/src/pages/chat, as far as it concerns the page state and its
 * controller: chat-state-page.ts, chat-state-controller.ts and their use in
 * chat-pane-state-owner.ts, chat-pane-retained-presentation.ts and chat-pane-lifecycle.ts.
 */
export function createPaneState(options: PaneStateOptions): PaneState {
  const { context, element, paneId } = options;
  const { gateway } = context;
  const destroyRef = inject(DestroyRef);
  const inputOwner = chatInputOwnerForContext(context);
  const stops: (() => void)[] = [];
  const presented = signal(options.presented);
  const inputOwnerRevision = signal(0);
  let alive = true;
  let live: ChatLiveEvents | undefined;

  const selected = () => untracked(options.selected);
  const isPresented = () => untracked(presented);
  const documentVisible = () => document.visibilityState !== "hidden";
  const visible = () => isPresented() && documentVisible();
  const active = computed(() => {
    inputOwnerRevision();
    return options.selected() && inputOwner.current === options.inputRegion();
  });

  // Runs before the engines end: they would release the composer that is passed on here.
  destroyRef.onDestroy(() => untracked(dispose));

  const render = createAngularRenderLifecycle({ host: element, presented, read: () => undefined });
  const routeKey = untracked(options.routeSessionKey);
  const host = untracked(() =>
    createPageState(
      context,
      render,
      {
        ...options.inlineCommands,
        isCurrent: () => alive,
        sessionKey: routeKey,
        agentId: parseAgentSessionKey(routeKey)?.agentId ?? options.agentId?.(),
        dispatchEvent: (event) => element.dispatchEvent(event),
        getBoundingClientRect: () => element.getBoundingClientRect(),
      },
      options.messageCache,
    ),
  );
  Object.assign(host, options.hostCallbacks);
  host.chatMetadataIsPresented = () => alive && visible();
  host.exportCurrentChat = () => exportCurrentChat(host, () => alive && isPresented());

  // Its options are read when they are needed: a rewind follows the reads that the composer has
  // then, since another pane may have taken over the earlier ones.
  const run = createChatRunEngine({
    ...options.run,
    paneId,
    host,
    cachedSession: () => live?.cachedSession(),
    attachmentReads: {
      get readSignal() {
        return composer.controller.attachmentReads.readSignal;
      },
      abortReads: () => composer.controller.attachmentReads.abortReads(),
    },
    readsReady: () => visible() && !options.run.readsDeferred?.(),
    beforeRefresh: () => reconcileApprovals(),
  });
  trackErrors(host, run.errors);
  const composer = createChatComposerState(host);
  const send = createChatSendEngine({
    ...options.send,
    state: host,
    participationBlocked: run.participationBlocked,
  });
  const talk = createPaneTalk(host, destroyRef);
  const models = createPaneModels(host);
  const activity = createPaneActivity(host, element);
  const composerOwner = createPaneComposerOwner({
    context,
    paneId,
    host,
    composer,
    region: () => untracked(options.inputRegion),
    presented: () => alive && selected() && isPresented(),
  });

  const reconcileApprovals = () => {
    const queue = context.overlays?.snapshot.approvalQueue;
    if (queue) {
      reconcileWaitingApprovalsFromSnapshot(host, queue);
    }
  };
  const resolveRouteKey = (key: string) =>
    parseCatalogSessionKey(key) ? key : resolveSessionKey(key, gateway.snapshot.hello);
  const adoptHandoff = (sessionKey: string) => options.takeHandoff?.(host, sessionKey)?.();

  const ownsSnapshot: PaneState["ownsSnapshot"] = (target) => {
    const { hello, assistantAgentId, agentsList } = host;
    return (
      resolveChatSnapshotKey(host, target) ===
      resolveChatSnapshotKey(
        {
          settings: gateway.connection,
          client: gateway.snapshot.client,
          hello,
          assistantAgentId,
          agentsList,
        },
        target,
      )
    );
  };

  /** Shows what is known of the session before the gateway answers. */
  const openInitialSession = () => {
    const sessionKey = routeKey && resolveRouteKey(routeKey);
    if (!sessionKey) {
      return;
    }
    host.sessionKey = sessionKey;
    if (parseCatalogSessionKey(sessionKey)) {
      return;
    }
    // Transcripts and drafts are stored per account, which the client names.
    host.client = gateway.snapshot.client;
    const initialRun = readAcknowledgedInitialRun(host);
    const snapshot = readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey });
    if (snapshot && ownsSnapshot({ sessionKey })) {
      applyChatCacheSnapshot(host, snapshot);
      options.onSnapshotApplied?.(host, snapshot);
    } else {
      options.hydrateSnapshot?.(host, sessionKey, ownsSnapshot);
    }
    admitInitialChatTurn(host, initialRun);
  };

  const publishPendingRunState = () => {
    if (host.chatStreamRenderFrame != null) {
      chatRunPresentation(host).publish("immediate", false);
    }
  };

  /** The same conversation under another key: everything stays, only the owner may change. */
  const renameSession = (sessionKey: string) => {
    const load = getChatHistoryLoadState(host);
    publishPendingRunState();
    host.sessionKey = sessionKey;
    const initialRun = readAcknowledgedInitialRun(host);
    const agentId = parseAgentSessionKey(sessionKey)?.agentId;
    if (agentId) {
      applyChatAgentOwnerTransition(host, agentId);
    }
    live?.syncSession();
    admitInitialChatTurn(host, initialRun);
    // Reads, their cursor and the message subscription belong to the key they were made with.
    if (host.connected && load.phase !== "idle" && !parseCatalogSessionKey(sessionKey)) {
      void syncSelectedSessionMessageSubscription(host);
      void loadChatHistory(host, {
        startup: "startup" in load && load.startup,
        deferBranches: true,
      });
    }
  };

  /** Takes the name that the gateway gives the conversation, before anything reads with it. */
  const followGatewayKey = () => {
    const key = untracked(options.routeSessionKey).trim();
    const sessionKey = key && resolveRouteKey(key);
    if (
      sessionKey &&
      sessionKey !== host.sessionKey &&
      isSameConversation(host, sessionKey, resolveRouteKey)
    ) {
      renameSession(sessionKey);
    }
  };

  const suspendReads = () => {
    run.suspend();
    options.onReadsSuspended?.();
  };
  const resumeReads = () => {
    const read = run.resume();
    void refreshChatMetadata(host);
    void refreshChatBranches(host, { ifStale: true });
    options.onReadsResumed?.(read);
  };

  /** Ends what only makes sense on screen. */
  const closeSurfaces = () => {
    talk.stop();
    invalidateImageLightbox(host);
    clearSessionWorkspacePreviews(host);
  };

  const syncActive = () => {
    const isActive = untracked(active);
    if (!isActive || !isPresented()) {
      host.autoRetryRunId = undefined;
    }
    if (isActive && isPresented() && host.chatQueue.length > 0) {
      void refreshCurrentChatSessionList(host).catch(() => undefined);
      void resumeStoredChatOutboxes(host);
    }
  };

  const setPresented = (next: boolean) => {
    if (next === isPresented()) {
      return;
    }
    presented.set(next);
    options.onPresentationChange?.(next);
    if (!alive) {
      return;
    }
    if (next) {
      if (documentVisible()) {
        resumeReads();
      }
      adoptHandoff(host.sessionKey);
      composerOwner.claim();
    } else {
      cancelChatModelRecovery(host);
      retireChatBranchRequests(host);
      retirePullRequestRefreshes(host);
      suspendReads();
      closeSurfaces();
      host.sidebarContent = null;
      host.autoRetryRunId = undefined;
    }
    live?.syncForeground();
  };

  const openSession = (nextRouteKey: string): PaneSessionChange => {
    const sessionKey = nextRouteKey && resolveRouteKey(nextRouteKey);
    if (!alive || !sessionKey || !isSameConversation(host, sessionKey, resolveRouteKey)) {
      return "refused";
    }
    const renamed = sessionKey !== host.sessionKey;
    if (renamed) {
      renameSession(sessionKey);
    }
    adoptHandoff(sessionKey);
    if (renamed) {
      composerOwner.claim();
      activity.announce();
    }
    return renamed ? "renamed" : "unchanged";
  };

  const { hooks: ownerHooks } = options;
  const hooks: ChatLiveHooks = {
    ...ownerHooks,
    onClientChanged(client) {
      composerOwner.changeClient(client);
      ownerHooks?.onClientChanged?.(client);
    },
    stopTalk(stop) {
      talk.stop(stop);
      ownerHooks?.stopTalk?.(stop);
    },
    beforeOutboxRecovery() {
      composer.controller.persistence.persistChangedState();
      ownerHooks?.beforeOutboxRecovery?.();
    },
    reconcileApprovals() {
      reconcileApprovals();
      ownerHooks?.reconcileApprovals?.();
    },
  };

  function dispose() {
    if (!alive) {
      return;
    }
    run.retire();
    composerOwner.dispose();
    alive = false;
    for (const stop of stops.splice(0).toReversed()) {
      stop();
    }
    activity.dispose();
    host.accessPreferences?.disconnect();
    if (host.sidebarContent?.kind === "loading" || host.sidebarContent?.kind === "unavailable") {
      host.sidebarContent = null;
    }
    closeSurfaces();
    clearWorkspaceTimer(host.sessionWorkspaceState);
  }

  untracked(() => {
    openInitialSession();
    composerOwner.restore();
    adoptHandoff(host.sessionKey);
    if (options.draft !== undefined) {
      host.handleChatDraftChange(options.draft, []);
    }
  });
  const scroll = createChatScrollState(host);
  followChatTranscript({ host, run, captions: talk.captions });
  stops.push(gateway.subscribe(followGatewayKey));
  // Last: it applies the connection at once and starts the first reads.
  const events = createChatLiveEvents({
    host,
    context,
    engine: run,
    presented: isPresented,
    foreground: () => selected() && isPresented() && untracked(options.inputRegion) === "page",
    routeSessionKey: () => untracked(options.routeSessionKey),
    agentId: () => untracked(() => options.agentId?.()),
    hooks,
  });
  live = events;

  untracked(() => {
    composerOwner.connect();
    composerOwner.claim();
    reconcileApprovals();
    activity.announce();
    stops.push(
      // After the live events, which subscribed first: the draft follows the new account.
      gateway.subscribe(() => {
        composerOwner.claim();
        activity.announce();
      }),
      context.agentSelection.subscribe(() => {
        composerOwner.claim();
        activity.announce();
      }),
      subscribeChatPaneSettings(host, context),
      subscribeInitialTurnHandoff(() => void admitInitialTurnHandoff(host, host.sessionKey)),
      context.placementStartup.subscribe(() => {
        const admitted = admitInitialChatTurn(host, readAcknowledgedInitialRun(host));
        if (parseCatalogSessionKey(host.sessionKey)) {
          return;
        }
        if (admitted) {
          void loadChatHistory(host).then(() =>
            alive ? resumeStoredChatOutboxes(host) : undefined,
          );
        } else {
          void resumeStoredChatOutboxes(host);
        }
      }),
      context.chatSubmissions.subscribeCreate(() => composerOwner.adoptCreated()),
      context.overlays?.subscribe(reconcileApprovals) ?? (() => undefined),
      inputOwner.subscribe(() => {
        inputOwnerRevision.update((value) => value + 1);
        untracked(() => {
          if (active()) {
            composerOwner.claim();
          }
          syncActive();
        });
      }),
      listen(document, "visibilitychange", () => {
        if (!isPresented()) {
          return;
        }
        if (documentVisible()) {
          resumeReads();
        } else {
          publishPendingRunState();
          suspendReads();
        }
      }),
    );
  });

  return {
    host,
    run,
    live: events,
    composer,
    send: send.actions,
    outbox: send.outbox,
    scroll,
    talk,
    models,
    render,

    alive: () => alive,
    presented: presented.asReadonly(),
    active,
    runActivity: activity.runActivity,
    holdsQueuedEdit: computed(() => send.outbox.queuedEdit() !== null),
    attachments: composerOwner,

    setPresented: (next) => untracked(() => setPresented(next)),
    selectionChanged: () =>
      untracked(() => {
        if (alive) {
          composerOwner.claim();
          syncActive();
          events.syncForeground();
        }
      }),
    openSession: (key) => untracked(() => openSession(key)),
    ownsSnapshot,
    reconcileApprovals: () => untracked(reconcileApprovals),
  };
}

/** True for another name of the conversation that the host shows. */
function isSameConversation(
  host: ChatPageHost,
  sessionKey: string,
  resolve: (key: string) => string,
): boolean {
  const current = host.sessionKey;
  return (
    sessionKey === current ||
    areUiSessionKeysEquivalent(sessionKey, current) ||
    sessionKey === resolve(current) ||
    uiConversationMatches(host, current, sessionKey)
  );
}

/** The error state reports to one listener, which is the run engine. */
function trackErrors(host: ChatPageHost, errors: Signal<ChatErrors>): void {
  for (const key of ["pausedError", "lastError", "lastErrorDetail", "chatError"] as const) {
    Object.defineProperty(host, key, {
      ...Object.getOwnPropertyDescriptor(host, key),
      get: () => (getActiveConsumer() ? errors()[key] : host.readErrors()[key]),
    });
  }
}
