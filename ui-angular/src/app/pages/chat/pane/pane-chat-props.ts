import {
  computed,
  effect,
  inject,
  DestroyRef,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { isIncognitoSessionKey } from "@openclaw-src/shared/incognito-session-key.js";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { patchSettings } from "@ui/app/settings.ts";
import {
  navigateMarkdownSession,
  type SessionLinkTarget,
} from "@ui/components/markdown-session-links.ts";
import { personActivityRouting } from "@ui/components/person-activity-link.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { formatChatSelectionQuote } from "@ui/lib/chat/chat-selection-quote.ts";
import type { ChatRunError, ChatSelectionAnnotation } from "@ui/lib/chat/chat-types.ts";
import { storedChatOutboxScopeKey } from "@ui/lib/chat/outbox-store-scope.ts";
import { canCallGatewayMethod, canPresentGatewayMethod } from "@ui/lib/gateway-methods.ts";
import {
  pickFreshestObserverDigest,
  projectSessionObserverDigest,
  resolveChatPaneObserverRunId,
} from "@ui/lib/observer-digest.ts";
import {
  resolveStoredUiConversationIdentity,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import { resolveSessionWorkspace } from "@ui/lib/sessions/workspace.ts";
import { isChatBubbleMode } from "@ui/pages/chat/chat-bubble-mode.ts";
import {
  bindChatGoalActions,
  chatGoalPending,
  submitChatGoalDraft,
} from "@ui/pages/chat/chat-goals.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import { createChatPaneResourceProps } from "@ui/pages/chat/chat-pane-resource-presentation.ts";
import {
  createChatPaneQueuedEditProps,
  createChatPaneSessionActionCallbacks,
} from "@ui/pages/chat/chat-pane-session-controls.ts";
import { createSidebarFullMessageLoader } from "@ui/pages/chat/chat-pane-sidebar-layout.ts";
import { createChatPaneSendActions, dismissChatError } from "@ui/pages/chat/chat-pane-state.ts";
import { workspaceLinkPresentation } from "@ui/pages/chat/chat-pane-workspace-links.ts";
import { createChatQuestionActions } from "@ui/pages/chat/chat-question-actions.ts";
import { dismissRealtimeTalkError } from "@ui/pages/chat/chat-realtime.ts";
import { activeChatRunStartupStatus } from "@ui/pages/chat/chat-run-startup.ts";
import { hasTerminalRunStatus } from "@ui/pages/chat/chat-run-working.ts";
import { clearChatQueue, resumeChatQueue } from "@ui/pages/chat/chat-send-actions.ts";
import { chatSendPendingReason } from "@ui/pages/chat/chat-send-support.ts";
import {
  readChatSessionCommands,
  refreshChatCommands,
} from "@ui/pages/chat/chat-session-commands.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { createAsyncQuestionPresentation } from "@ui/pages/chat/components/chat-async-question.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import type { HumanMentionAccess } from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { sessionWorkspaceFileLinkProps } from "@ui/pages/chat/components/chat-session-workspace.ts";
import { sessionWorkspaceForHost } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { publishChatWorkContext } from "@ui/pages/chat/chat-work-context.ts";
import {
  chatFailureRunId,
  hasAbortableSessionRun,
  hasDirectSessionRun,
  type ChatRunUiStatus,
} from "@ui/pages/chat/run-lifecycle.ts";
import { lockChatScroll, scheduleChatScroll } from "@ui/pages/chat/scroll.ts";
import { isSidebarSlotVisible } from "@ui/pages/chat/sidebar-layout.ts";
import { resolveChatProjectionRunId } from "@ui/pages/chat/tool-stream-snapshot.ts";
import { workspaceResultConflictFromPlacement } from "@ui/pages/chat/workspace-conflict.ts";
import type { ChatPaneInputSignals } from "../../../chat/contracts/chat-pane";
import type { PaneDetailsProps, PaneRunStop } from "../../../chat/contracts/pane-core";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { Transcript, TranscriptProps } from "../../../chat/transcript/engine";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { storeSignal } from "../../../core/state/store-signal";
import { createChatComposerCapabilities, type ChatComposerCapabilities } from "../composer-state";
import type { PluginToolIcons } from "../panels";
import type { ChatSessionFeatures } from "../session-features";
import type { PaneAttention } from "./pane-attention";
import type { PaneCatalog, PaneCatalogAttachment } from "./pane-catalog";
import type { PaneComposerAccess } from "./pane-composer-access";
import type { PaneConnection } from "./pane-connection";
import type { PanePresentation } from "./pane-presentation";
import type { PaneProgress } from "./pane-progress-card";
import type { PaneReplyNavigation } from "./pane-reply-navigation";
import type { PaneRepository } from "./pane-repository";
import type { PaneRetryTimer } from "./pane-retry-timer";
import type { PaneSessionCreation } from "./pane-session-creation";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

registerChatSessionEnglish();

const NOTHING: [] = [];

/** What only the pane knows and the view model needs. */
// ui/src describes these with ChatProps, which its generated declarations have as `any`.
type PaneSessionActions = Pick<ChatComposerProps, "onAbort" | "onCompact" | "onQueueCopy"> &
  Pick<TranscriptProps, "onForkMessage" | "onRewindMessage">;
type PaneSendActions = Pick<ChatComposerProps, "onSend"> &
  Pick<TranscriptProps, "onPermissionRetry"> &
  Pick<
    ChatComposerProps,
    "onGatewayQuestionChange" | "onGatewayQuestionSubmit" | "onGatewayQuestionSkip"
  > &
  Pick<Parameters<typeof createAsyncQuestionPresentation>[1], "onAsyncQuestionSubmit">;
type ResourceReader = ReturnType<typeof createChatPaneResourceProps>;
type PaneResourceProps = Pick<
  TranscriptProps,
  | "retainGroupedToolOutput"
  | "autoExpandToolCalls"
  | "toolMessageSource"
  | "inlineCommands"
  | "fullMessageAgentId"
  | "widgetLayout"
  | "displayFacts"
  | "assistantName"
  | "assistantAvatar"
  | "assistantAvatarUrl"
  | "assistantAvatarSource"
  | "senderAgentAvatars"
  | "mediaReadAllowed"
  | "mediaPolicyEpoch"
  | "connectionEpoch"
  | "embedSandboxMode"
  | "allowExternalEmbedUrls"
  | "fetchLinkFavicon"
  | "assistantAttachmentAuthToken"
  | "resolveArtifactDownload"
  | "basePath"
  | "sessionPublicOrigin"
  | "resourceBasePath"
>;

export type PaneChatPropsOptions = {
  context: ApplicationContext;
  element: HTMLElement;
  inputs: ChatPaneInputSignals;
  selected: Signal<boolean>;
  state: PaneState;
  connection: PaneConnection;
  facts: PaneSessionFacts;
  presentation: PanePresentation;
  repository: PaneRepository;
  progress: PaneProgress;
  catalog: PaneCatalog;
  creation: PaneSessionCreation;
  attention: PaneAttention;
  access: PaneComposerAccess;
  replies: PaneReplyNavigation;
  retryTimer: Signal<PaneRetryTimer>;
  transcript: Transcript;
  registerHumanMentionAccess: (access: HumanMentionAccess) => () => void;
  panels: PanePanels;
  features: ChatSessionFeatures;
  toolIcons: PluginToolIcons;
};

/**
 * What the conversation view of a pane shows and calls. The functions keep their identity, unless
 * they belong to the run or the session that was on screen when they were made. Text that is being
 * streamed or typed does not change the object: read `stream`, `draft` and `mentions` from it, or
 * the signals of the engines.
 *
 * Port of `render` in ui/src/pages/chat/chat-pane-render.ts and of `paneChatProps` in
 * chat-pane-layout-render.ts.
 */
export type PaneChatProps =
  ReturnType<typeof createPaneChatProps>["chatProps"] extends Signal<infer Props> ? Props : never;

export function createPaneChatProps(options: PaneChatPropsOptions) {
  const { context, element, inputs, selected, connection, facts, presentation, repository } =
    options;
  const { progress, catalog, creation, attention, access, replies, transcript } = options;
  const { panels, features } = options;
  const { host, run, live, composer, send, outbox, talk, active, presented, alive } = options.state;
  const { gateway, row } = facts;
  const { controller } = composer;
  const config = storeSignal(context.config, () => context.config.current);
  const agentsList = storeSignal(context.agents, () => context.agents.state.agentsList);
  const placementStartup = storeSignal(context.placementStartup, () => undefined);
  const dockOpen = storeSignal(
    { subscribe: (notify) => context.assistantDock?.subscribe(notify) ?? (() => undefined) },
    () => context.assistantDock?.homeOpen ?? false,
  );
  const branding = storeSignal(context.theme, () => context.theme.branding, { equal: Object.is });
  const workspace = storeSignal(sessionWorkspaceForHost(host), () => undefined);
  const capabilities: ChatComposerCapabilities = createChatComposerCapabilities(host);
  const readResources: (...args: Parameters<ResourceReader>) => PaneResourceProps =
    createChatPaneResourceProps();
  const dismissedConflicts = signal<ReadonlyMap<string, string>>(new Map());
  // Times such as "5 minutes ago" are written anew each minute.
  const minute = signal(Date.now());
  const minutes = createVisiblePoll(60_000, () => minute.set(Date.now()));
  effect(() => {
    if (presented()) {
      minutes.start();
    } else {
      minutes.stop();
    }
  });

  const catalogShown = facts.catalog;
  const selectedAgent = computed(() =>
    agentsList()?.agents.find((agent) => agent.id === facts.agentId()),
  );
  const mainKey = computed(() =>
    resolveUiConfiguredMainKey({ agentsList: agentsList(), hello: gateway().hello }),
  );
  const cachedSession = computed(() =>
    facts.cachedSessionStatePending() ? facts.cachedSessionState() : undefined,
  );
  const isHomeDock = computed(() => inputs.inputRegion() === "dock" && !inputs.subagentReader());
  const talkView = computed(() => talk.view(), {
    equal: (previous, next) =>
      Object.entries(previous).every(
        ([key, value]) =>
          key === "realtimeTalkConversationState" || Object.is(value, Reflect.get(next, key)),
      ),
  });
  const conversationVisible = computed(() => isSidebarSlotVisible(panels.layout(), "conversation"));
  const observerRunId = computed(() => {
    const session = row();
    run.nonText();
    const digest = pickFreshestObserverDigest(
      host.observerDigest,
      projectSessionObserverDigest(session?.key ?? host.sessionKey, session?.observerDigest),
    );
    return resolveChatPaneObserverRunId({ localRunId: host.chatRunId, session, digest });
  });
  const workspaceConflict = computed(() => {
    const session = row();
    const conflict = workspaceResultConflictFromPlacement(session?.placement);
    return conflict &&
      dismissedConflicts().get(session?.key ?? host.sessionKey) !== conflict.stagedResultRef
      ? conflict
      : undefined;
  });
  const canAbortRun = computed(() => {
    row();
    return Boolean(host.chatRunId) || (cachedSession()?.runActive ?? hasAbortableSessionRun(host));
  });
  const workspaceOfSession = computed(() => {
    const session = row();
    return resolveSessionWorkspace({
      session,
      agentWorkspace: selectedAgent()?.workspace,
      worktreePath: session?.worktree
        ? features.worktreePaths().get(session.worktree.id)?.path
        : undefined,
    });
  });
  const ownsSubagentsPanel = computed(() => !catalogShown() && !inputs.compact());

  const isCurrentAgent = () => {
    const generation = untracked(connection.connectionGeneration);
    const agentId = untracked(facts.agentId);
    return () =>
      alive() &&
      untracked(connection.connectionGeneration) === generation &&
      untracked(facts.agentId) === agentId;
  };
  const sessionActions = computed((): PaneSessionActions => {
    row();
    void [host.client, host.sessionKey, host.chatRunId, host.connected, gateway()];
    return createChatPaneSessionActionCallbacks({
      getSnapshot: () => context.gateway.snapshot,
      state: host,
      sessionParticipationBlocked: run.participationBlocked(),
      onDenied: (reason) => connection.publishHeaderError(reason, undefined, true),
      onRewind: (entryId) => run.rewind(entryId),
      onFork: async (entryId) => {
        await run.fork(entryId);
      },
    });
  });
  const sendActions = computed((): PaneSendActions => {
    const { canSend, modelRequiredReason } = access.availability();
    const native = access.nativeConversation();
    return createChatQuestionActions({
      state: host,
      questionState: attention.questions,
      sendActions: createChatPaneSendActions(host, {
        canSend,
        modelRequiredReason,
        continueSession: catalog.key() ? () => creation.continueCatalog() : undefined,
        addSuggestion: access.suggestionViewer()
          ? () => features.addCurrentSessionSuggestion()
          : undefined,
      }),
      canSend: canSend && native && host.connected,
      isCurrent: alive,
    });
  });
  const progressActions = computed(() => progress.actions(access.canWriteProgressCard()));
  const progressRefresh = computed(() =>
    access.canWriteProgressCard() &&
    access.availability().canSend &&
    access.nativeConversation() &&
    progress.details()
      ? progress.refresh()
      : undefined,
  );
  const fullMessageLoader = computed(() => {
    void [host.sessionKey, host.client, host.connected, host.connectionEpoch, gateway()];
    return createSidebarFullMessageLoader(host, context.gateway);
  });

  const isPresented = () => presented();
  const slotIsPresented = () =>
    presented() && presentation.visuallyPresented() && conversationVisible();
  const presentations = {
    presented: {
      owner: element,
      isPresented: () => (active() || Boolean(inputs.subagentReader())) && presented(),
    },
    progressCardVisibility: { owner: element, isPresented },
    transcriptVisible: { owner: element, isPresented: slotIsPresented },
  };
  const showEarlier = () =>
    untracked(() => {
      const messageId = inputs.routeMessageId();
      const isRevealing = run.older.loading() || replies.access()?.navigationId === messageId;
      if (messageId && run.older.error()?.retryMessage && !isRevealing) {
        const route = new URL(window.location.href);
        if (
          route.searchParams.get("message") === messageId &&
          route.searchParams.get("transcript") === host.currentSessionId
        ) {
          void replies.open(messageId, route);
          return;
        }
      }
      void run.older.load();
    });
  const setReply = (target: ChatPageHost["chatReplyTarget"]) => composer.setReply(target ?? null);
  /** The selection was made in what this connection and agent showed. */
  const askCompanion = computed(() => {
    connection.connectionGeneration();
    facts.agentId();
    const isCurrent = isCurrentAgent();
    return (annotation: ChatSelectionAnnotation) => {
      if (!isCurrent() || host.sessionKey !== annotation.sessionKey) {
        return false;
      }
      const quote = formatChatSelectionQuote(annotation);
      return annotation.comment.trim()
        ? panels.openSessionCompanion(quote)
        : panels.openSessionCompanion("", `${quote}\n\n`);
    };
  });
  const handlers = {
    onProgressManipulate: () => lockChatScroll(host),
    onShowEarlier: showEarlier,
    onSearchEarlier: () => run.older.loadForSearch(),
    onDownloadCatalogAttachment: (file: PaneCatalogAttachment) => catalog.download(file),
    onRetrySessionPlacementStartup: () => context.placementStartup.retry(host.sessionKey),
    onDiscardSessionPlacementStartup: () => context.placementStartup.discard(host.sessionKey),
    onOpenTalkSettings: () => context.navigate("talk"),
    onTypingChange: (typing: boolean, preview?: string, cursor?: number) =>
      features.sendTypingState(typing, preview, cursor),
    onOpenSessionLink: (target: SessionLinkTarget) => navigateMarkdownSession(context, target),
    onRefresh: () => run.refresh(),
    onHistoryIntent: (event: Event) => transcript.history?.intent(event),
    onAssistantAttachmentLoaded: () => scheduleChatScroll(host),
    getDraft: () => host.chatMessage,
    getMentions: () => host.chatMentions ?? [],
    getQueue: () => host.chatQueue,
    onSlashIntent: () => refreshChatCommands(host),
    getSkillCommands: () => readChatSessionCommands(host) ?? [],
    onSlashCommand: (command: string) => void host.handleSendChat(command),
    onToggleRealtimeTalk: () => (untracked(row)?.providerReview ? undefined : void talk.toggle()),
    onToggleRealtimeCamera: () => void talk.toggleCamera(),
    onSwitchRealtimeCamera: () => void talk.switchCamera(),
    onDismissError: () => dismissChatError(host),
    onDismissRealtimeTalkError: () => dismissRealtimeTalkError(host),
    onDismissRealtimeTalkInputNotice: () =>
      host.realtimeTalk.update({ realtimeTalkInputNotice: null }),
    onQueueResume: () => resumeChatQueue(host),
    onQueueClear: () => clearChatQueue(host),
    onQueueRetry: (id: string) => send.queue.retry(id),
    onQueueSteer: (id: string) => send.queue.steer(id),
    onDiscardQueuedMessage: (id: string) => host.removeQueuedMessage(id, "discard"),
    onGoalSubmit: (
      draft: Parameters<typeof submitChatGoalDraft>[1],
      submissionAction: Parameters<typeof submitChatGoalDraft>[2],
    ) => submitChatGoalDraft(host, draft, submissionAction),
    onSessionSelect: (key: string) =>
      untracked(() => inputs.onPaneSessionChange()?.(inputs.paneId(), key)),
    onComposerWidthChange: (value: string | undefined) => {
      host.settings = patchSettings({ chatMessageMaxWidth: value });
    },
    onOpenWorkspace: () => panels.rails().openPanelSlot("workspace"),
    onOpenSubagent: (key: string) => panels.showSubagents(key),
    onOpenSubagents: (focus?: boolean) => panels.showSubagents(null, focus),
    onOpenSidebar: (content: SidebarContent) => {
      const slot = host.handleOpenSidebar(content);
      if (slot) {
        panels.navigateMobileHost({ area: "panels", slot });
      }
      return slot;
    },
    onRefreshHistory: () => void run.refresh(),
  };
  const hideProgressCard = computed(() => {
    const card = progress.card();
    return card ? progress.hide.bind(progress, card) : undefined;
  });
  const workspaceLinks = computed(() => {
    workspace();
    const session = row();
    const links = sessionWorkspaceFileLinkProps(
      host,
      session,
      features.composer.controls()?.permission,
    );
    return {
      ...links,
      ...workspaceLinkPresentation(host, () => panels.onSidebarPanelOpened("workspace"), links),
    };
  });
  const recoverSession = () => {
    controller.persistence.restore();
    controller.persistence.persistChangedState();
  };
  const composerRecovery = computed(
    () => {
      const { client, connected, settings, currentSessionId, sessionKey } = host;
      gateway();
      return {
        state: host,
        identity: JSON.stringify([
          settings.gatewayUrl,
          connected && client?.recoveryScopeReady ? client.recoveryScope : null,
          storedChatOutboxScopeKey(resolveStoredUiConversationIdentity(host, sessionKey)),
          currentSessionId,
        ]),
        onRestored: recoverSession,
      };
    },
    { equal: (left, right) => left.identity === right.identity },
  );

  const canAbort = computed(() => !run.participationBlocked() && canAbortRun());
  const runStop = computed((): PaneRunStop | undefined => {
    const { onAbort } = sessionActions();
    const status: ChatRunUiStatus | null | undefined = host.chatRunStatus;
    const { disabledBanner } = access.availability();
    return disabledBanner?.presentation && canAbort() && onAbort && !hasTerminalRunStatus(status)
      ? {
          target: JSON.stringify([
            connection.connectionGeneration(),
            host.sessionKey,
            host.currentSessionId,
            observerRunId() ?? host.chatRunId,
            row()?.activeRunIds,
          ]),
          onAbort,
        }
      : undefined;
  });

  /** On a wide screen the notice of a subagent that is only read has the button to stop it. */
  const stopInNotice = computed(
    () =>
      panels.sessionPresentation() === "desktop" &&
      !inputs.subagentReader() &&
      access.availability().disabledBanner?.presentation === "compact",
  );
  const headerStop = computed(() => (stopInNotice() ? undefined : runStop()));

  /** Everything about the transcript, the run and its history. */
  const transcriptProps = computed(() => {
    const session = row();
    const isCatalog = catalogShown();
    const providerPaused = Boolean(session?.providerReview);
    const olderError = run.older.error();
    const olderLoading = run.older.loading();
    const hasOlder = run.older.hasOlder();
    const startup = context.placementStartup.get(host.sessionKey);
    placementStartup();
    outbox.queue();
    const pendingReason = chatSendPendingReason(host, host.sessionKey, startup !== null);
    const runActive = hasDirectSessionRun(host);
    const { placement } = features.composer;
    const conflict = workspaceConflict();
    const runError: ChatRunError | null | undefined =
      isCatalog || providerPaused || access.archived()
        ? null
        : (host.chatRunError ?? placement().runError);
    return {
      transcript,
      paneId: inputs.presentationId(),
      sessionKey: host.sessionKey,
      announceTranscript: active() && presented(),
      // Cached rows awaiting their first history commit are a restored frame: paint them now.
      // A new session's own first turn is not restored; it keeps its arrival motion.
      restoring:
        cachedSession() !== undefined ||
        (!isCatalog &&
          !host.chatSubmissions?.readInitial(host.sessionKey, host.client, host.currentSessionId) &&
          host.chatMessages.length > 0 &&
          !chatHistoryRequests(host).acceptedHistory),
      loading: isCatalog
        ? catalog.history.catalogLoading
        : (!host.connected && !host.currentSessionId) ||
          host.chatLoading ||
          (!runActive && pendingReason !== null && startup === null),
      routeLoadingSkeleton: inputs.routeLoadingSkeleton() && run.initialHistoryUnavailable(),
      historyState: isCatalog ? undefined : host,
      historyPagination:
        hasOlder || olderLoading
          ? {
              hasMore: hasOlder,
              error: olderError?.message,
              connected: host.connected,
              loading:
                olderLoading || (isCatalog ? catalog.history.catalogLoading : host.chatLoading),
              onShowEarlier: handlers.onShowEarlier,
              onSearchEarlier:
                access.nativeConversation() && !host.chatLoading
                  ? handlers.onSearchEarlier
                  : undefined,
            }
          : undefined,
      catalogPreviewImage: isCatalog ? catalog.history.catalogPreviewImage : undefined,
      catalogAttachments: isCatalog ? catalog.history.catalogAttachments : undefined,
      onDownloadCatalogAttachment: isCatalog ? handlers.onDownloadCatalogAttachment : undefined,

      messages: isCatalog ? catalog.history.catalogMessages : host.chatMessages,
      toolMessages: isCatalog ? NOTHING : host.chatToolMessages,
      guardianNotices: isCatalog ? NOTHING : host.guardianNotices,
      contextHandoff: isCatalog ? null : host.chatContextHandoff,
      streamSegments: isCatalog ? NOTHING : host.chatStreamSegments,
      reasoning: isCatalog ? null : host.chatReasoning,
      streamStartedAt: isCatalog ? null : host.chatStreamStartedAt,
      runId: isCatalog
        ? null
        : resolveChatProjectionRunId({
            localRunId: host.chatRunId,
            activeRunIds: session?.activeRunIds,
            queue: host.chatQueue,
          }),
      runUsageById: isCatalog ? undefined : host.chatRunUsageById,
      showThinking: host.settings.chatShowThinking,
      showToolCalls: host.settings.chatShowToolCalls,
      persistCommentary: host.settings.chatPersistCommentary !== false,

      sending: host.chatSending || features.suggestions().adding,
      placementStartup: startup ?? placement().startup,
      onRetrySessionPlacementStartup: startup?.retryable
        ? handlers.onRetrySessionPlacementStartup
        : undefined,
      onDiscardSessionPlacementStartup: startup?.initialTurn
        ? handlers.onDiscardSessionPlacementStartup
        : undefined,
      environmentStartStatus:
        session?.placement?.state === "provisioning" ? session.placement.startStatus : undefined,
      canAbort: canAbort(),
      runActive,
      startupStatus: activeChatRunStartupStatus(host.chatRunStartup),
      waitingApproval: host.waitingApprovalStatuses.size > 0,
      compactionStatus: host.compactionStatus,
      fallbackStatus: isHomeDock() ? null : host.fallbackStatus,
      providerPolicyNotice: isCatalog ? null : host.providerPolicyNotice,

      error: !conversationVisible() ? null : providerPaused ? host.pausedError : host.lastError,
      errorDetail: host.lastErrorDetail,
      diskSpace: placement().diskSpace,
      workerRuntimeInstall: placement().workerRuntimeInstall,
      runError,
      workspaceConflict: conflict,
      onDismissWorkspaceConflict:
        conflict && session
          ? () =>
              dismissedConflicts.update((refs) =>
                new Map(refs).set(session.key, conflict.stagedResultRef),
              )
          : undefined,
      messageReactions: features.reactions(),
      onReact: features.canReactToCurrentSession() ? features.handleMessageReaction : undefined,
      replyMessageAccess: replies.access(),
      loadFullAssistantMessage: fullMessageLoader(),
      onRefresh: handlers.onRefresh,
      onHistoryIntent: handlers.onHistoryIntent,
      onAssistantAttachmentLoaded: handlers.onAssistantAttachmentLoaded,
      onDismissError: handlers.onDismissError,
      onScrollToBottom: host.scrollToBottom,
    };
  });

  /** Writing and sending. */
  const composerProps = computed(() => {
    const session = row();
    const isCatalog = catalogShown();
    const providerPaused = Boolean(session?.providerReview);
    const availability = access.availability();
    const native = access.nativeConversation();
    const selfProfileId = access.selfProfileId();
    const suggestions = features.suggestions();
    const controls = features.composer.controls();
    const pendingControls = access.pendingControls();
    const view = talkView();
    const blocked = run.participationBlocked();
    const mobile = panels.mobileHost();
    const mentionsUnsupported = !native || Boolean(session?.incognito) || !selfProfileId;
    const canWriteSuggestions = features.hasMultipleIdentities();
    const stop = stopInNotice() ? runStop() : undefined;
    composer.attachments();
    composer.pendingAttachmentReads();
    composer.attachmentReadRevision();
    outbox.queuedEdit();
    const queuedEdit: ChatComposerProps["queuedEdit"] = createChatPaneQueuedEditProps(
      host,
      blocked,
    );
    outbox.pendingInputs();
    const setsReply = access.sessionDisabled() ? undefined : setReply;
    return {
      ...pendingControls,
      ...sendActions(),
      ...availability,
      ...controller.attachmentControls(),
      disabledBanner:
        availability.disabledBanner && stop
          ? { ...availability.disabledBanner, stop }
          : availability.disabledBanner,
      disabledReasonAction: creation.catalogReason()?.action,
      ownsComposer: active() && presented(),
      hideComposerSessionCards: isHomeDock(),
      cameraActive: presentation.conversationPresented(),
      onRemoveAttachment: panels.removeBrowserAnnotation,
      registerBrowserAnnotationFocus: panels.registerBrowserAnnotationFocus,
      draftSource: controller.draftSource,
      composerRecovery:
        availability.disabledBanner?.kind === "composer-replacement" ? null : composerRecovery(),
      composerPredictions: {
        enabled: config().composerPredictionsEnabled === true,
        active: !isCatalog && active() && presented(),
        gateway: context.gateway,
      },
      dictationRecovery: access.dictationRecovery(),
      asyncQuestionStorage: native ? controller.persistence.durableScope : null,
      sendShortcut: host.settings.chatSendShortcut,
      followUpMode: access.followUpMode(),
      suggestionComposer: access.suggestionViewer(),
      typingActors: canWriteSuggestions ? features.typingViews() : NOTHING,
      typingOverflow: canWriteSuggestions ? features.typingOverflow() : undefined,
      onTypingChange: access.typingEnabled() ? handlers.onTypingChange : undefined,

      mentionsUnsupported,
      mentionDirectory:
        host.connected && host.client && !mentionsUnsupported && !blocked
          ? {
              client: host.client,
              ownerKey: selfProfileId,
              connectionEpoch: host.connectionEpoch,
              params: { sessionKey: host.sessionKey, agentId: facts.agentId() },
              ...features.sessionMentionInvitationProps(),
            }
          : undefined,
      registerHumanMentionAccess: options.registerHumanMentionAccess,

      modelCatalog: host.chatModelCatalog,
      modelSwitching: Boolean(host.chatModelSwitchPromises[host.sessionKey]),
      composerControls: controls?.model,
      permissionPicker: controls?.permission,
      toolOverrides: session?.toolOverrides,
      capabilityMenu: capabilities.menu() ?? undefined,
      onOpenContext: canPresentGatewayMethod(gateway(), "sessions.usage", "operator.read", {
        requireAdvertisement: false,
      })
        ? panels.openContextPanel
        : undefined,

      queue: host.chatQueue,
      pausedQueueIds: outbox.parked(),
      queuedEdit,
      onQueueRemove: host.removeQueuedMessage,
      onDiscardQueuedMessage: handlers.onDiscardQueuedMessage,
      onQueueResume: providerPaused ? undefined : handlers.onQueueResume,
      onQueueClear: handlers.onQueueClear,
      onQueueRetry: providerPaused ? undefined : handlers.onQueueRetry,
      onQueueSteer:
        !pendingControls.canSteerNow || !hasDirectSessionRun(host) || providerPaused
          ? undefined
          : handlers.onQueueSteer,
      onQueueMove: blocked ? undefined : host.moveQueuedChatMessage,

      goalPending: chatGoalPending(host),
      onGoalAction: bindChatGoalActions(host, session?.goal, isCurrentAgent()),
      goalDraftMode: composer.goalMode(),
      onGoalDraftModeChange: composer.setGoalMode,
      onGoalSubmit: native ? handlers.onGoalSubmit : undefined,

      replyTarget: composer.replyTarget(),
      onClearReply: () => setReply(null),
      onSetReply: setsReply,
      getDraft: handlers.getDraft,
      getMentions: handlers.getMentions,
      getQueue: handlers.getQueue,
      onHistoryKeydown: host.handleChatInputHistoryKey,
      onSlashIntent: handlers.onSlashIntent,
      getSkillCommands: handlers.getSkillCommands,
      onSlashCommand: native ? handlers.onSlashCommand : undefined,

      realtimeTalkActive: view.realtimeTalkActive,
      realtimeTalkStatus: view.realtimeTalkStatus,
      realtimeTalkDetail: view.realtimeTalkDetail,
      realtimeTalkInputNotice: view.realtimeTalkInputNotice,
      realtimeTalkInputLevel: view.realtimeTalkInputLevel,
      realtimeTalkVideoStream: view.realtimeTalkVideoStream,
      realtimeTalkCameraDevices: view.realtimeTalkCameraDevices,
      realtimeTalkVideoCapable: view.realtimeTalkVideoCapable,
      realtimeTalkVideoPending: view.realtimeTalkVideoPending,
      realtimeTalkCameraError: view.realtimeTalkCameraError,
      realtimeTalkInputDeviceId: host.settings.realtimeTalkInputDeviceId,
      readRealtimeTalkConversation: talk.captions,
      onUseSystemDefaultMicrophone: talk.useSystemMicrophone() ?? undefined,
      onToggleRealtimeTalk: handlers.onToggleRealtimeTalk,
      onToggleRealtimeCamera: handlers.onToggleRealtimeCamera,
      onSwitchRealtimeCamera: handlers.onSwitchRealtimeCamera,
      onDismissRealtimeTalkError: handlers.onDismissRealtimeTalkError,
      onDismissRealtimeTalkInputNotice: handlers.onDismissRealtimeTalkInputNotice,
      onOpenTalkSettings: handlers.onOpenTalkSettings,
      onOpenDictationSettings: handlers.onOpenTalkSettings,

      sessionSuggestions:
        canWriteSuggestions || session?.invitedAccess === "suggest" ? suggestions.rows : NOTHING,
      sessionSuggestionLiveResolutions: suggestions.liveResolutions,
      sessionSuggestionRole: suggestions.role,
      sessionSuggestionBusyIds: suggestions.busy,
      sessionSuggestionsArchived: suggestions.archived,
      canResolveSessionSuggestions: suggestions.canResolve,
      onResolveSessionSuggestion: features.resolveSessionSuggestion,
      onCloseSessionSuggestion: features.closeSessionSuggestion,

      mobileComposer: mobile !== undefined,
      mobileKeyboardVisible: mobile?.keyboardVisible,
      onComposerEditingChange: mobile?.onComposerEditingChange,
      mobileActivities:
        mobile || (isHomeDock() && dockOpen()) ? features.mobileActivities() : undefined,
    };
  });

  /** The parts that the details show too. */
  const detailsShared = computed(() => {
    const session = row();
    const { snapshot } = repository;
    const report = snapshot();
    const settings = host.settings;
    return {
      ...panels.childRoster(),
      ...progressActions(),
      progressCardRefresh: progressRefresh(),
      collapseTaskProgress: settings.chatCollapseTaskProgress === true,
      gatewayScope: gatewayPresentationScope(context.gateway),
      userId:
        access.selfProfileId() ??
        (gateway().selfUser === null ? null : (context.sessions.presentation.profileId ?? null)),
      personActivity: personActivityRouting(context),
      detailsWorkspace: {
        ...workspaceOfSession(),
        branch: session?.repository?.branch ?? session?.worktree?.branch ?? report?.branch?.branch,
      },
      pullRequests: repository.visible(),
      pullRequestsGateway: context.gateway,
      pullRequestsSessionId: session?.sessionId,
      pullRequestsBranch: report?.branch,
      pullRequestsBranchDismissed: repository.branchDismissed(),
      pullRequestsStatus: report?.status,
      onDismissPullRequest: repository.dismiss,
      onDismissPullRequestsBranch: repository.dismissBranch,
      onOpenSessionDiff: panels.rails().sessionWorkspace.onOpenDiff
        ? () => {
            panels.rails().sessionWorkspace.onOpenDiff?.();
            panels.onSidebarPanelOpened("detail");
          }
        : undefined,
      onOpenWorkspace: handlers.onOpenWorkspace,
      onOpenProcesses: ownsSubagentsPanel() ? panels.openProcesses() : undefined,
      onOpenSubagent: ownsSubagentsPanel() ? handlers.onOpenSubagent : undefined,
      onOpenSubagents: ownsSubagentsPanel() ? handlers.onOpenSubagents : undefined,
      onSessionSelect: handlers.onSessionSelect,
      onCompact: sessionActions().onCompact,
    };
  });

  const recovery = computed(() => {
    const session = row();
    if (!chatFailureRunId(host.chatRunError, session)) {
      return undefined;
    }
    const { canSend } = access.availability();
    const native = access.nativeConversation();
    const switching = Boolean(host.chatModelSwitchPromises[host.sessionKey]);
    const { modelSetupRequired, requiredReason } = features.composer.modelSetup();
    const agent = selectedAgent();
    facts.archived();
    return creation.runRecovery({
      canSend: host.connected && canSend && native,
      canRetry: !requiredReason && !switching,
      cancelRetry: options.retryTimer().cancel,
      isCurrentAgent: isCurrentAgent(),
      sessionId: session?.sessionId,
      openFailureModelPicker:
        native && access.available() && !modelSetupRequired
          ? features.composer.controls()?.openFailureModelPicker
          : undefined,
      modelSettingsAgentId:
        !catalogShown() && !facts.cachedSessionStatePending() && agent && agent.kind !== "system"
          ? facts.agentId()
          : undefined,
      refreshHistory: catalogShown() ? undefined : handlers.onRefreshHistory,
    });
  });

  const chatProps = computed(() => {
    const session = row();
    const isCatalog = catalogShown();
    const card = progress.card();
    const retryTimer = options.retryTimer();
    const user = access.selfUser();
    const main = mainKey();
    const board = panels.resolveBoardView();
    const actions = sessionActions();
    const current = {
      now: minute(),
      applicationContext: context,
      contextGateway: context.gateway,
      gatewayClient: host.client,
      connected: host.connected,
      offline: gateway().offlineStable,
      guestWelcome: context.guestWelcome,
      sessions: host.sessionsResult,
      sessionHost: {
        assistantAgentId: host.assistantAgentId,
        agentsList: host.agentsList,
        hello: host.hello,
      },
      currentSessionId: host.currentSessionId,
      currentAgentId: facts.agentId(),
      agentsList: host.agentsList,
      mainKey: main,
      incognito: Boolean(session?.incognito) || isIncognitoSessionKey(host.sessionKey),
      sessionAdmitted: session !== undefined,
      contextUsage: facts.cachedSessionState()?.contextUsage,
      providerUsage: {
        basePath: host.basePath,
        modelAuthStatusResult: host.modelAuthStatusResult,
      },
      userName: user?.name ?? host.userName,
      userAvatar: user?.avatarUrl ?? host.userAvatar,
      channelAvatar: session ?? undefined,
      branding: branding(),
      chatMessageMaxWidth: host.settings.chatMessageMaxWidth,
      onComposerWidthChange: handlers.onComposerWidthChange,
      chatBubbleMode: isChatBubbleMode(
        host.settings,
        host.sessionKey,
        config().chatBubblesEnabled,
        main,
      ),
      canvasPluginSurfaceUrl: host.canvasPluginSurfaceUrl,
      mediaOwner: host,
      boardProvider: board.provider,

      ...transcriptProps(),
      ...composerProps(),
      ...detailsShared(),
      ...actions,
      onRewindMessage: access.archived() ? undefined : actions.onRewindMessage,
      ...facts.transcriptSession(),
      ...attention.view(),
      ...workspaceLinks(),
      ...readResources(host, context),
      ...recovery(),

      detailsEnabled: !isCatalog && !inputs.compact(),
      progressCard: card?.card ?? null,
      progressCardIdentity: card?.identity,
      progressCardLifetime: card?.lifetime,
      progressCardInitialLoading: progress.loading(),
      progressCardRefresh: card ? progressRefresh() : undefined,
      onDismissProgressCard: hideProgressCard(),
      onProgressManipulate: handlers.onProgressManipulate,

      githubPublication: features.publication.view(),
      githubPublicationTasks: features.publication.tasks(),
      readProviderReview: features.providerReview,
      retryTimer: host.chatModelSwitchPromises[host.sessionKey] ? undefined : retryTimer,
      onCancelScheduledRetry: !canAbortRun() && retryTimer.runId ? retryTimer.cancel : undefined,

      onOpenSidebar: handlers.onOpenSidebar,
      onRequestOpenImage: host.beginImageOpen,
      onOpenImage: host.handleOpenImage,
      onSideChatSelection: askCompanion(),
      onOpenSessionLink: handlers.onOpenSessionLink,
      onNavigate: context.navigate,
      onFindWorkspaceFile:
        !isCatalog &&
        host.sessionWorkspaceReadDisabledReason === null &&
        canCallGatewayMethod(gateway(), "sessions.files.list", "operator.read")
          ? panels.rails().onFindWorkspaceFile
          : undefined,
      pluginToolIcons: options.toolIcons,

      onTranscriptAnnouncementRef: presentation.registerTranscriptAnnouncement,
      onComposerShellRef: presentation.registerComposerShell,
      onComposerFloatRef: presentation.registerComposerFloat,
      onActivityPillsLayout: presentation.setActivityLayout,
      ...presentations,
    };
    return {
      ...current,
      // Change too often for the rest: a view that reads one of these follows it by itself.
      get stream(): string | null {
        return isCatalog ? null : run.stream();
      },
      get runStatus(): ChatRunUiStatus | null | undefined {
        return host.chatRunStatus;
      },
      get draft() {
        return composer.draft();
      },
      get mentions() {
        return composer.mentions();
      },
      get readingHistory() {
        return host.chatReadingHistory;
      },
      get showNewMessages() {
        return (
          (panels.sessionPresentation() !== "desktop" || conversationVisible()) &&
          host.chatNewMessagesBelow
        );
      },
    };
  });

  const details = computed((): PaneDetailsProps => {
    const { sessionKey, messages, runActive } = transcriptProps();
    return {
      ...detailsShared(),
      connected: host.connected,
      sessionKey,
      currentAgentId: facts.agentId(),
      messages,
      runActive,
      selectedSession: facts.transcriptSession().selectedSession,
      progressCard: progress.details()?.card ?? null,
      progressCardRefreshReserved: !host.connected || access.canWriteProgressCard(),
      showTaskProgress: progress.shown(),
    };
  });

  // Other panes, such as the home dock, offer to attach what this one works on.
  effect(() => {
    workspace();
    if (inputs.inputRegion() !== "page") {
      return;
    }
    const preview = host.sessionWorkspaceState?.previews.find(
      (entry) => entry.id === host.sessionWorkspaceState?.activePreviewId,
    )?.content;
    const file =
      preview?.kind === "file" && isSidebarSlotVisible(panels.layout(), "workspace")
        ? preview
        : undefined;
    const value =
      presented() && selected()
        ? {
            sessionKey: host.sessionKey,
            sessionId: host.currentSessionId ?? undefined,
            agentId: facts.agentId(),
            workspace: file?.root ?? workspaceOfSession().root ?? undefined,
            file: file?.path,
          }
        : undefined;
    untracked(() => publishChatWorkContext(context, element, value));
  });
  inject(DestroyRef).onDestroy(() => publishChatWorkContext(context, element));

  // As in ui/src, a pane that nobody sees keeps the view that it had.
  let shown: ReturnType<typeof chatProps> | undefined;
  const visible = computed(() => presented() && presentation.documentVisible());
  const parked = computed(() => {
    if (visible() || !shown) {
      shown = chatProps();
    }
    return shown;
  });

  return {
    chatProps: parked,
    details,
    runStop: headerStop,
    capabilities,
    /** For Escape outside the composer. */
    stopRun: () => {
      const target = run.stopTarget();
      return target ? () => void run.stop(target) : undefined;
    },
  };
}
