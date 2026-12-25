import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { readPresenceEntries, type PresencePayload } from "@ui/app/user-profile.ts";
import { PRESENTATION_CHANGED_EVENT } from "@ui/lib/presentation.ts";
import { isBoardSnapshot } from "@ui/lib/protocol-validators.generated/board.js";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { runSessionNavigationIntent } from "@ui/lib/sessions/navigation-handoff.ts";
import { resolveSessionKey } from "@ui/lib/sessions/navigation.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import {
  getChatHistoryLoadState,
  isChatHistoryLoading,
  isChatHistoryRetrying,
} from "@ui/pages/chat/chat-history-state.ts";
import {
  consumePaneSessionHandoff,
  preparePaneSessionHandoff,
} from "@ui/pages/chat/chat-pane-shared.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { publishChatWorkContext } from "@ui/pages/chat/chat-work-context.ts";
import type { HumanMentionAccess } from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import {
  getTranscriptState,
  resetThreadPresentation,
  resetTranscriptSession,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { activeQueuedMessageEdit } from "@ui/pages/chat/queued-message-edit.ts";
import type {
  ChatPaneHandle,
  ChatPaneInputChanges,
  ChatPaneInputSignals,
} from "../../../chat/contracts/chat-pane";
import type { PanePanelsCore } from "../../../chat/contracts/pane-panels";
import { createTranscript, type Transcript } from "../../../chat/transcript/engine";
import { dismissConfirmedActionPopovers } from "../../../chat/transcript/view/rewind-confirmation";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { ChatComposerCapabilities } from "../composer-state";
import type { ChatLiveHooks } from "../live-events";
import type { ChatSessionSnapshot } from "../platform/session-message-cache";
import { createPanePanels, createPluginToolIcons, type PanePanelsWithRegion } from "../panels";
import {
  createPanePlacement,
  createPaneSessionFeatures,
  type ChatSessionFeatures,
} from "../session-features";
import { createPaneAttention } from "./pane-attention";
import { createPaneBindings, type PaneBindings } from "./pane-bindings";
import { createPaneCatalog } from "./pane-catalog";
import { createPaneChatProps, type PaneChatProps } from "./pane-chat-props";
import { createPaneComposerAccess, type PaneComposerAccess } from "./pane-composer-access";
import { createPaneConnection } from "./pane-connection";
import { createPaneDetailsOutputs } from "./pane-details-outputs";
import { createPaneHandoff, type PaneHandoff } from "./pane-handoff";
import { createPaneHydration, type PaneHydration } from "./pane-hydration";
import type { PaneStateOptions } from "./pane-options";
import { createPanePresentation, type PanePresentation } from "./pane-presentation";
import { createPaneProgress } from "./pane-progress-card";
import { createPaneReadMarks } from "./pane-read-marks";
import { createPaneReplyNavigation } from "./pane-reply-navigation";
import { createPaneRepository } from "./pane-repository";
import { createPaneResources } from "./pane-resources";
import { createPaneRetryTimer } from "./pane-retry-timer";
import { createPaneSessionCreation, type PaneSessionCreation } from "./pane-session-creation";
import { createPaneSessionFacts } from "./pane-session-facts";
import { adoptPrefetchedHistory, hydrateStoredSnapshot } from "./pane-snapshots";
import { createPaneState, type PaneState } from "./pane-state";
import { createPaneViewEffects } from "./pane-view-effects";

export type ChatPaneOptions = {
  /** The openclaw-chat-pane element. */
  element: HTMLElement;
  inputs: ChatPaneInputSignals;
  /** The first values. Later ones go through the setters, since the page also writes them. */
  active: boolean;
  presented: boolean;
  visuallyPresented: boolean;
  /** From `prepareChatPane`. */
  inlineCommands?: PaneStateOptions["inlineCommands"];
};

/** One mounted pane: its state, its features, and the view model that a component renders. */
export interface ChatPane {
  readonly core: PanePanelsCore;
  readonly state: PaneState;
  readonly panels: PanePanelsWithRegion;
  readonly features: ChatSessionFeatures;
  readonly transcript: Transcript;
  /** `core.chatProps`, with the types that the Angular views can rely on. */
  readonly chatProps: Signal<PaneChatProps>;
  readonly composerAccess: PaneComposerAccess;
  /** For the elements that the view registers, and for what of the pane is on screen. */
  readonly presentation: PanePresentation;
  readonly bindings: Pick<PaneBindings, "registerComposerView">;
  readonly handoff: Pick<PaneHandoff, "queuedSubmit" | "clearQueuedSubmit" | "registerDictation">;
  /** The dialogs that the plus menu of the composer opens. */
  readonly capabilityDialogs: ChatComposerCapabilities["dialogs"];
  /** Set while the pane asks before a conversation with a dashboard is cleared. */
  readonly resetConfirmation: PaneSessionCreation["resetConfirmation"];
  /** What the page calls. `attachChatPaneElement` puts it on the element. */
  readonly handle: ChatPaneHandle;
  /**
   * The route names another conversation. A pane keeps the one it was created for, so its owner
   * has to replace this pane then.
   */
  readonly outdated: Signal<boolean>;

  readonly selected: Signal<boolean>;
  setActive(value: boolean): void;
  setPresented(value: boolean): void;
  setVisuallyPresented(value: boolean): void;
}

/** Everything that exists only after the page state, and that its hooks already want to reach. */
type Parts = Pick<ReturnType<typeof createPaneChatProps>, "chatProps" | "details" | "runStop"> & {
  readonly detailsOutputs: ReturnType<typeof createPaneDetailsOutputs>["outputs"];
};

/**
 * Creates a pane in the injection context of its component, which also ends it. Implements
 * PaneCore and ChatPaneHandle. Port of the assembly in ui/src/pages/chat/chat-pane-lifecycle.ts,
 * chat-pane-state-owner.ts and chat-pane-runtime-view.tsx.
 */
export function createChatPane(options: ChatPaneOptions): ChatPane {
  const context = inject(APPLICATION_CONTEXT);
  const { element, inputs } = options;
  const { gateway } = context;
  const paneId = untracked(inputs.paneId);
  const presentationId = untracked(inputs.presentationId);
  const created = signal<PaneState | undefined>(undefined);
  const parts = signal<Parts | undefined>(undefined);
  const selected = signal(options.active);
  const outdated = signal(false);
  const presence = signal<PresencePayload | undefined>(undefined);
  const mentionAccess = signal<HumanMentionAccess | undefined>(undefined);
  const alive = () => untracked(created)?.alive() ?? true;
  const currentHost = () => untracked(created)?.host;
  const presented = computed(() => created()?.presented() ?? options.presented);

  // The page state applies the connection while it is created, so it calls hooks of parts that do
  // not exist yet. They run in the same call, in their order, once everything exists.
  let waiting: (() => void)[] | undefined = [];
  const whenReady = (task: () => void) => {
    if (waiting) {
      waiting.push(task);
    } else {
      task();
    }
  };
  let access: PaneComposerAccess | undefined;
  let hydration: PaneHydration | undefined;

  const connection = createPaneConnection({ context, host: currentHost, alive, presented });
  const presentation = createPanePresentation({
    element,
    alive,
    presented,
    visuallyPresented: options.visuallyPresented,
  });
  const handoff = createPaneHandoff({
    element,
    state: created,
    connection,
    presentation,
  });
  const catalog = createPaneCatalog({
    context,
    host: currentHost,
    alive,
    connection,
    profileRelation: inputs.catalogProfileRelation,
    readsReady: () => hydration?.readsReady() ?? false,
  });

  let draftOwner = { client: gateway.snapshot.client, scope: gatewayPresentationScope(gateway) };
  /** An open draft belongs to the client and the account that it was opened with. */
  const retireForeignDrafts = () => {
    const { client } = gateway.snapshot;
    const scope = gatewayPresentationScope(gateway);
    if (draftOwner.client !== client || draftOwner.scope !== scope) {
      draftOwner = { client, scope };
      connection.retireDrafts();
    }
  };

  const snapshotApplied = (snapshot: ChatSessionSnapshot) =>
    whenReady(() => {
      features.syncSessionReactions();
      const target = facts.resolveChatReadTarget();
      if (target && snapshot.progressCard !== undefined) {
        progress.hydrate(target, snapshot.progressCard);
      }
    });
  const openInPage = (sessionKey: string) =>
    untracked(inputs.onPaneSessionChange)?.(paneId, sessionKey);

  const hooks: ChatLiveHooks = {
    onConnectionChanged: (change) =>
      whenReady(() => {
        const { phase } = gateway.snapshot;
        const connected = phase === "connected" ? gateway.readPresence?.() : undefined;
        presence.set(connected && { presence: connected });
        catalog.retire(true);
        detailsOutputs.retire();
        readMarks.reset();
        connection.advance();
        replies.retire();
        connection.retireMutations();
        retireForeignDrafts();
        repository.reset();
        transcript.history?.reset();
        connection.bind(null);
        facts.observe();
        panels.hooks.onConnectionChanged(change);
        features.hooks.onConnectionChanged(change);
      }),
    onConnected: (client, isCurrent) =>
      whenReady(() => {
        connection.bind(client);
        facts.observe();
        attention.connected(client, isCurrent);
        panels.hooks.onConnected(client, isCurrent);
        features.hooks.onConnected(client, isCurrent);
      }),
    onDisconnected: () =>
      whenReady(() => {
        connection.bind(null);
        attention.disconnected();
        panels.hooks.onDisconnected();
      }),
    onStartupHistory: (sessionKey, committed) =>
      whenReady(() => hydration?.defer(sessionKey, committed)),
    loadCatalog: () =>
      new Promise((resolve, reject) => whenReady(() => void catalog.load().then(resolve, reject))),
    onAgentsLoaded: () =>
      whenReady(() => {
        facts.observe();
        panels.hooks.onAgentsLoaded();
      }),
    onSnapshotInvalidated: () => whenReady(() => progress.invalidate()),
    onCanonicalSession: (sessionKey) =>
      whenReady(() =>
        untracked(inputs.onPaneSessionChange)?.(paneId, sessionKey, { replace: true }),
      ),
    onReadsResumed: () =>
      whenReady(() => {
        if (untracked(presented)) {
          readMarks.mark(selectedChatSessionRow(state.host));
        }
      }),
    onSelectedSession: (row) =>
      whenReady(() => {
        facts.observe();
        if (untracked(presented)) {
          readMarks.mark(row);
        }
        panels.refreshSwarmRoster();
        features.hooks.onSelectedSession(row);
      }),
    onSessionDeleted: (sessionKey, fallback, pending) =>
      whenReady(() => untracked(inputs.onSessionDeleted)?.(paneId, sessionKey, fallback, pending)),
    retireSessionActions: () => whenReady(connection.retireMutations),
    onSessionInvalidated: (reason) =>
      whenReady(() => {
        if (reason === "runner-availability") {
          resources.invalidate();
        } else {
          resources.reconcile();
        }
      }),
    onSessionMessage: (payload) => whenReady(() => features.hooks.onSessionMessage(payload)),
    onEvent: (event) =>
      whenReady(() => {
        catalog.handleEvent(event.event);
        if (event.event === "presence") {
          const entries = readPresenceEntries(event.payload);
          presence.set(entries && { presence: entries });
        }
        attention.handleEvent(event);
        panels.hooks.onEvent(event);
        features.hooks.onEvent(event);
      }),
  };

  const state = createPaneState({
    context,
    element,
    paneId,
    routeSessionKey: inputs.sessionKey,
    agentId: inputs.agentId,
    selected,
    inputRegion: inputs.inputRegion,
    presented: options.presented,
    draft: untracked(inputs.draft),
    messageCache: untracked(inputs.chatMessagesBySession),
    inlineCommands: options.inlineCommands,
    hostCallbacks: {
      createChatSession: () => creation.create(),
      forkChatSession: (title) => features.forkConversation(title),
      confirmConversationReset: () => creation.confirmReset(),
      refreshSessionPullRequests: (request) => repository.refresh(request),
      openSessionCompanion: (question) => panels.openSessionCompanion(question),
      reviewQueuedMessageEdit: () => reviewQueuedEdit(),
      getWorkContext: () => untracked(inputs.workContext),
      isRouteSessionPending: () => inputs.routeResolutionPending(),
    },
    send: {
      canSend: () => access?.canSubmit() ?? false,
      nativeConversation: () => access?.nativeConversation() ?? true,
      onDiscarded: (item) =>
        getTranscriptState(presentationId).transcriptRenderContext.onAsyncQuestionDiscard?.(item),
    },
    run: {
      openSession: openInPage,
      handOffDraft: (sessionKey, draft) =>
        preparePaneSessionHandoff(context, paneId, sessionKey, draft),
      onDenied: (reason) => connection.publishHeaderError(reason, undefined, true),
      onIncompleteRestore: handoff.showIncompleteRestore,
      onOlderReadsRetired: () => whenReady(() => transcript.history?.allowViewportFill()),
      catalog: {
        history: catalog.history,
        loadPage: catalog.loadOlder,
        reload: catalog.refresh,
      },
      readsDeferred: () => untracked(() => hydration?.transcriptPending() ?? false),
    },
    onSnapshotApplied: (_host, snapshot) => snapshotApplied(snapshot),
    hydrateSnapshot: (host, sessionKey, ownsSnapshot) =>
      hydrateStoredSnapshot({
        context,
        host,
        store: untracked(inputs.sessionSnapshotStore),
        sessionKey,
        ownsSnapshot,
        tasks: {
          alive,
          applied: snapshotApplied,
          restoreBoard: ({ snapshot, receivedAtMs }) => {
            if (isBoardSnapshot(snapshot)) {
              whenReady(() => panels.restoreBoardSnapshot(snapshot, receivedAtMs));
            }
          },
        },
      }),
    takeHandoff: (host, sessionKey) => {
      const left = consumePaneSessionHandoff(context, paneId, sessionKey);
      return left ? () => handoff.apply(host, sessionKey, left) : undefined;
    },
    onPresentationChange: (next) => {
      connection.presentationChanged();
      element.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
      if (next) {
        readMarks.beginActivation();
      } else {
        // Before the reads end, since these may still want to save what they have.
        detailsOutputs.retire();
        connection.retireMutations();
        panels.presentedChanged(false);
        resources.retire();
        publishChatWorkContext(context, element);
      }
    },
    onReadsResumed: (read) =>
      whenReady(() => {
        const { host } = state;
        catalog.resume();
        if (hydration && read && (hydration.transcriptPending() || !facts.historyAccepted())) {
          hydration.defer(host.sessionKey, read);
        }
        hydration?.resume();
        readMarks.mark(selectedChatSessionRow(host));
        view.openRouteMessage();
      }),
    onReadsSuspended: () => catalog.retire(true),
    hooks,
  });
  const { host, run } = state;
  created.set(state);

  const facts = createPaneSessionFacts({ context, state, routeSessionKey: inputs.sessionKey });
  const repository = createPaneRepository({ context, state, connection });
  const deferral = createPaneHydration({
    context,
    state,
    connection,
    facts,
    presentation,
    tasks: {
      transcriptCommitted: () => features.cacheSessionReactions(),
      hydrate: () => {
        panels.hydrate();
        features.hydrate();
      },
      markRead: (row) => readMarks.mark(row),
      refreshPullRequests: (request) => void repository.refresh(request),
    },
  });
  hydration = deferral;
  const readMarks = createPaneReadMarks({
    context,
    state,
    readsReady: () => untracked(() => deferral.readsReady()),
  });
  const progress = createPaneProgress({
    context,
    state,
    connection,
    facts,
    hydration: deferral,
    presentation,
  });
  const transcript = createTranscript({
    paneId: presentationId,
    host,
    scroll: state.scroll,
    filtered: () => getTranscriptState(presentationId).search.snapshot.query.trim() !== "",
    history: { older: run.older, presented: presentation.conversationPresented },
    geometryEventTarget: element,
    getComposerFloat: () => untracked(presentation.composerFloat),
    getComposerActivityLayout: () => untracked(presentation.activityLayout),
  });
  const replies = createPaneReplyNavigation({
    context,
    inputs,
    state,
    transcript,
    panels: { onSidebarPanelOpened: (slot) => panels.onSidebarPanelOpened(slot) },
    awaitDomCommit: presentation.awaitDomCommit,
  });
  const resources = createPaneResources({
    context,
    state,
    facts,
    presentation,
    panels: {
      commitSidebarLayout: (layout, change) => panels.commitSidebarLayout(layout, change),
    },
  });

  const complete = () => {
    const ready = parts();
    if (!ready) {
      throw new Error("The pane is read before it is complete.");
    }
    return ready;
  };
  const openReply = computed(() => replies.access()?.open);
  const base = {
    context,
    element,
    host,
    inputs,
    run,
    live: state.live,
    composer: state.composer,
    alive: state.alive,
    active: state.active,
    presented: state.presented,
    visuallyPresented: presentation.visuallyPresented,
    mergedChrome: computed(() => inputs.viewport()?.mergedChrome === true),
    paneWidth: presentation.paneWidth,
    composerShell: presentation.composerShell,
    registerHeaderElement: presentation.registerHeaderElement,
    awaitDomCommit: presentation.awaitDomCommit,

    connectedClient: connection.connectedClient,
    connectionGeneration: connection.connectionGeneration,
    captureConnectionScope: connection.captureConnectionScope,
    isConnectionScopeCurrent: connection.isConnectionScopeCurrent,
    headerOutcomeOwner: connection.headerOutcomeOwner,
    ownsHeaderOutcome: connection.ownsHeaderOutcome,
    ownsHeaderOutcomeScope: connection.ownsHeaderOutcomeScope,
    publishHeaderError: connection.publishHeaderError,
    mutationSignal: connection.mutationSignal,
    draftSignal: connection.draftSignal,

    title: facts.title,
    resolveChatReadTarget: facts.resolveChatReadTarget,
    resourceSessionObservation: facts.resourceSessionObservation,
    archived: facts.archived,
    transcriptSession: facts.transcriptSession,
    catalogSession: computed(() => catalog.history.catalogSession),
    presence: presence.asReadonly(),

    ownsChatSnapshot: state.ownsSnapshot,
    cachedSessionState: facts.cachedSessionState,
    cachedSessionStatePending: facts.cachedSessionStatePending,
    cacheSessionState: facts.cacheSessionState,

    transcriptHydrationPending: deferral.transcriptPending,
    sessionDetailsDeferred: deferral.detailsDeferred,
    requestSessionDetails: deferral.requestDetails,

    getHumanMentionAccess: mentionAccess.asReadonly(),
    repository: repository.repository,
    visibleDetailsPullRequests: repository.visibleDetails,
    detailsProgressCardPresentation: progress.details,
    detailsProgressCardInitialLoading: progress.detailsLoading,
    detailsProgressCardError: progress.error,
    showTaskProgress: progress.shown,
    detailsOutputs: computed(() => complete().detailsOutputs()),
    details: computed(() => complete().details()),
    runStop: computed(() => complete().runStop()),
    stagedAttachmentGatewayOwner: state.attachments.attachmentOwner,
    desktopTarget: resources.desktopTarget,
    openMessage: computed(() => {
      const open = openReply();
      return open && ((messageId: string) => void open(messageId));
    }),
    chatProps: computed(() => complete().chatProps()),
  };
  const core: PanePanelsCore = { ...base, placement: createPanePlacement(base) };

  const panels = createPanePanels(core);
  const features = createPaneSessionFeatures(core, panels);
  const detailsOutputs = createPaneDetailsOutputs({
    context,
    state,
    facts,
    hydration: deferral,
    panels,
  });
  const attention = createPaneAttention({ context, state, facts, panels });
  const creation = createPaneSessionCreation({
    context,
    inputs,
    state,
    connection,
    catalog,
    facts,
    panels,
  });
  const composerAccess = createPaneComposerAccess({
    context,
    state,
    facts,
    connection,
    catalog,
    creation,
    presence,
    routeResolutionPending: inputs.routeResolutionPending,
    features,
  });
  access = composerAccess;
  const props = createPaneChatProps({
    context,
    element,
    inputs,
    selected,
    state,
    connection,
    facts,
    presentation,
    repository,
    progress,
    catalog,
    creation,
    attention,
    access: composerAccess,
    replies,
    retryTimer: createPaneRetryTimer({
      context,
      state,
      facts,
      addingSuggestion: () => features.suggestions().adding,
    }),
    transcript,
    registerHumanMentionAccess(next) {
      mentionAccess.set(next);
      return () => mentionAccess.update((current) => (current === next ? undefined : current));
    },
    panels,
    features,
    toolIcons: createPluginToolIcons(core),
  });
  parts.set({ ...props, detailsOutputs: detailsOutputs.outputs });
  const bindings = createPaneBindings({
    context,
    element,
    inputs,
    state,
    selected,
    presentation,
    panels,
    features,
    stopRun: props.stopRun,
  });
  const view = createPaneViewEffects({
    element,
    inputs,
    state,
    facts,
    presentation,
    transcript,
    replies,
    panels,
  });

  const reviewQueuedEdit = () => {
    const edit = activeQueuedMessageEdit(host);
    if (!edit || !alive()) {
      return;
    }
    const { client } = host;
    const { agentId, sessionKey } = edit;
    const target = sessionNavigationTarget({
      context,
      face: "chat",
      sessionKey,
      agentId,
      exactKey: true,
    });
    runSessionNavigationIntent(element, {
      agentId,
      face: "chat",
      sessionKey,
      commit: () => {
        if (
          !alive() ||
          host.client !== client ||
          gateway.snapshot.client !== client ||
          activeQueuedMessageEdit(host) !== edit
        ) {
          return false;
        }
        untracked(inputs.onFocusPane)?.(paneId, "review-edit");
        context.navigate("chat", target.options);
        return true;
      },
    });
  };

  const setActive = (next: boolean) =>
    untracked(() => {
      if (next !== selected()) {
        selected.set(next);
        state.selectionChanged();
        if (next) {
          bindings.adoptWorkContext();
        }
      }
    });
  const setPresented = (next: boolean) =>
    untracked(() => {
      if (next === state.presented()) {
        return;
      }
      presentation.presentedChanging(() => {
        state.setPresented(next);
        if (!alive()) {
          return;
        }
        if (next) {
          bindings.adoptWorkContext();
          panels.presentedChanged(true);
          features.presentedChanged(true);
          panels.refreshSwarmRoster();
          repository.refresh();
          return;
        }
        repository.unwatch();
        view.clearAttention();
        creation.cancelResetConfirmation();
        features.presentedChanged(false);
        connection.retireDrafts();
        dismissConfirmedActionPopovers(element);
        resetTranscriptSession(presentationId, element);
      });
    });

  const routeKey = (key: string) =>
    parseCatalogSessionKey(key) ? key : resolveSessionKey(key, gateway.snapshot.hello);
  const synchronize = (changes: ChatPaneInputChanges) => {
    const sessionKey = inputs.sessionKey();
    if (sessionKey && (changes.sessionKey || changes.catalogProfileRelation)) {
      const next = routeKey(sessionKey);
      if (changes.sessionKey) {
        panels.beforeSessionChange(next);
      }
      const change = state.openSession(sessionKey);
      outdated.set(change === "refused");
      if (change !== "refused") {
        if (changes.catalogProfileRelation && parseCatalogSessionKey(next)) {
          catalog.open();
        }
        facts.observe();
      }
    }
    if (outdated()) {
      return;
    }
    if (changes.sessionKey || changes.inputRegion) {
      state.selectionChanged();
    }
    const draft = inputs.draft();
    if (changes.draft && draft !== undefined && draft !== host.chatMessage) {
      host.handleChatDraftChange(draft, []);
    }
    bindings.adoptWorkContext();
    features.syncSessionReactions();
    panels.inputsChanged(changes);
    features.inputsChanged(changes);
    if (changes.routeResolutionPending && !inputs.routeResolutionPending()) {
      void resumeStoredChatOutboxes(host);
    }
    if (changes.focusComposer) {
      if (inputs.focusComposer()) {
        view.requestFocus();
      } else {
        view.dropFocusRequest();
      }
    }
  };
  const readInputs = () => ({
    catalogProfileRelation: JSON.stringify(inputs.catalogProfileRelation()),
    sessionKey: inputs.sessionKey(),
    inputRegion: inputs.inputRegion(),
    draft: inputs.draft(),
    focusComposer: inputs.focusComposer(),
    routeResolutionPending: inputs.routeResolutionPending(),
  });
  let previous = untracked(readInputs);
  effect(() => {
    const next = readInputs();
    inputs.workContextAttachment();
    const last = previous;
    previous = next;
    untracked(() => {
      if (alive()) {
        synchronize({
          catalogProfileRelation: next.catalogProfileRelation !== last.catalogProfileRelation,
          sessionKey: next.sessionKey !== last.sessionKey,
          inputRegion: next.inputRegion !== last.inputRegion,
          draft: next.draft !== last.draft,
          focusComposer: next.focusComposer !== last.focusComposer,
          routeResolutionPending: next.routeResolutionPending !== last.routeResolutionPending,
        });
      }
    });
  });

  effect(() => {
    const snapshot = facts.gateway();
    retireForeignDrafts();
    if (
      snapshot.phase === "connected" &&
      !readSessionMethodAccess(snapshot, {
        method: "sessions.groups.create",
        requiredScope: "operator.write",
      }).allowed
    ) {
      connection.retireDrafts();
    }
  });
  effect(() => {
    presentation.paneWidth();
    presentation.composerFloat();
    presentation.activityLayout();
    untracked(() => transcript.syncViewportGeometry());
  });
  effect(() => {
    if (inputs.ownsRouteComposer()) {
      untracked(() => handoff.adoptBootComposer());
      if (transcript.positionSettled()) {
        finishBootFrame("transcript");
      }
    }
  });
  const catalogPoll = createVisiblePoll(5_000, () => void catalog.poll());
  effect(() => {
    if (presented() && catalog.key()) {
      catalogPoll.start();
    } else {
      catalogPoll.stop();
    }
  });

  inject(DestroyRef).onDestroy(() => {
    dismissConfirmedActionPopovers(element);
    resetThreadPresentation(presentationId);
  });

  untracked(() => {
    const tasks = waiting ?? [];
    waiting = undefined;
    for (const task of tasks) {
      task();
    }
    facts.observe();
    if (inputs.focusComposer()) {
      view.requestFocus();
    }
    bindings.adoptWorkContext();
    presentation.announceStart();
  });

  const read = <T>(value: () => T): T => untracked(value);
  const ownsClient = () => host.client === gateway.snapshot.client;
  const handle: ChatPaneHandle = {
    adoptPrefetchedHistory: (history, requestedCursor) =>
      read(() =>
        adoptPrefetchedHistory(state, history, requestedCursor, () =>
          features.syncSessionReactions(),
        ),
      ),
    prepareForEviction: () =>
      read(() => {
        if (host.sessionKey) {
          state.composer.flushForRouteSwitch();
        }
      }),
    discardStagedAttachments: () => read(() => state.attachments.discardAttachments()),
    resumeStagedAttachments: () => read(() => state.attachments.keepAttachments()),
    captureNavigationFace: () => read(() => panels.captureNavigationFace()),
    focusComposerInput: () => bindings.focusComposer(),
    stageSelectionComment: (annotation) => read(() => bindings.stageSelectionComment(annotation)),
    startRealtimeTalk: (playback) =>
      read(() => {
        if (
          state.active() &&
          presentation.conversationPresented() &&
          host.connected &&
          !host.realtimeTalk.snapshot.realtimeTalkActive
        ) {
          void host.toggleRealtimeTalk(playback);
        }
      }),

    get transcriptLoading() {
      return read(() => isChatHistoryLoading(getChatHistoryLoadState(host)));
    },
    get transcriptReady() {
      return read(() => {
        const { phase } = getChatHistoryLoadState(host);
        return host.connected && ownsClient() && (phase === "committed" || phase === "failed");
      });
    },
    get historyRecovering() {
      return read(() => ownsClient() && isChatHistoryRetrying(host));
    },
    get conversationPresented() {
      return read(presentation.conversationPresented);
    },
    get hasQueuedMessageEdit() {
      return read(state.holdsQueuedEdit);
    },
    get runActivity() {
      return read(state.runActivity);
    },
    get composerReady() {
      return state.composer.element.textarea?.isConnected === true;
    },
    get composerElement() {
      return state.composer.element.textarea;
    },
    get composerRestored() {
      return (async () => {
        const load = read(() => getChatHistoryLoadState(host));
        if (load.phase === "in-flight" && load.startup) {
          await load.promise;
          await presentation.awaitDomCommit();
        }
        await state.composer.controller.persistence.restoring;
      })();
    },
    get headerElement() {
      return read(presentation.headerElement);
    },
    get updateComplete() {
      return presentation.awaitDomCommit();
    },
  };

  return {
    core,
    state,
    panels,
    features,
    transcript,
    chatProps: props.chatProps,
    composerAccess,
    presentation,
    bindings,
    handoff,
    capabilityDialogs: props.capabilities.dialogs,
    resetConfirmation: creation.resetConfirmation,
    handle,
    outdated: outdated.asReadonly(),
    selected: selected.asReadonly(),
    setActive,
    setPresented,
    setVisuallyPresented: presentation.setVisuallyPresented,
  };
}
