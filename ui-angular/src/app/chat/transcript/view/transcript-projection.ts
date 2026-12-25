import type { Signal } from "@angular/core";
import { untracked } from "@angular/core";
import { readModelFallbackNotice } from "@openclaw-src/shared/model-fallback-notice.ts";
import { currentThemeBranding } from "@ui/app/theme-branding.ts";
import { channelSenderAvatarMemoKey } from "@ui/lib/chat/channel-sender-avatar.ts";
import type { MessageGroup, ToolCard } from "@ui/lib/chat/chat-types.ts";
import { localParticipantIdentityKey } from "@ui/lib/chat/sender-label.ts";
import { extractToolCardsCached } from "@ui/lib/chat/tool-cards.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import { chatItemGroups } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import { assistantGroupCanOwnActiveRunStatus } from "@ui/pages/chat/chat-assistant-reply.ts";
import type { AutomationProjection } from "@ui/pages/chat/chat-automation-projection-loader.ts";
import { indexContextGrowth } from "@ui/pages/chat/chat-context-growth.ts";
import { createPendingSteerLookup } from "@ui/pages/chat/chat-pending-input-display.ts";
import { indexQuestionPrompts } from "@ui/pages/chat/chat-question-placement.ts";
import { projectChatReasoning } from "@ui/pages/chat/chat-reasoning.ts";
import { indexRecordedSubagentStopNames } from "@ui/pages/chat/chat-subagent-history.ts";
import {
  groupReadsHandoffRoster,
  projectSubagentStatus,
} from "@ui/pages/chat/chat-subagent-wait.ts";
import type { SystemEventRenderItem } from "@ui/pages/chat/chat-system-event-grouping.ts";
import {
  buildCachedChatItems,
  getExpandedToolCards,
  getExpandedUserMessages,
  getExpansionStateVersion,
  getExplicitToolExpansion,
  syncToolCardExpansionState,
  toggleExpansionState,
} from "@ui/pages/chat/chat-thread.ts";
import type { TranscriptSearchQuery } from "@ui/pages/chat/chat-transcript-query.ts";
import { readAsyncQuestions } from "@ui/pages/chat/components/chat-async-question-content.ts";
import { buildChatArchiveNotice } from "@ui/pages/chat/components/chat-divider.ts";
import { userMessageDelivery } from "@ui/pages/chat/components/chat-message-group-frame.ts";
import { assistantMediaPolicyKey } from "@ui/pages/chat/components/chat-message-media.ts";
import type { ChatPositionIndex } from "@ui/pages/chat/components/chat-position-projection.ts";
import { createReplyPreviewResolver } from "@ui/pages/chat/components/chat-reply-preview.ts";
import {
  getTranscriptState,
  transcriptRewindOptions,
  type ChatThreadProps,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import {
  createTranscriptActions,
  createTranscriptMessageOptions,
} from "@ui/pages/chat/components/chat-transcript-actions.ts";
import {
  createLiveStatusSignature,
  projectTranscriptActivity,
} from "@ui/pages/chat/components/chat-transcript-activity.ts";
import { latestTranscriptAnnouncement } from "@ui/pages/chat/components/chat-transcript-announcement.ts";
import {
  resolveTranscriptAssistantIdentity,
  resolveTranscriptAvatarPlacement,
  resolveTranscriptParticipants,
} from "@ui/pages/chat/components/chat-transcript-identity.ts";
import type { TranscriptRow } from "@ui/pages/chat/components/chat-transcript-layout.ts";
import {
  expandReplyTargetWork,
  projectTranscriptChain,
  projectTranscriptIndex,
  projectTranscriptRows,
  type PlacedContentRow,
} from "@ui/pages/chat/components/chat-transcript-message-index.ts";
import { projectTranscriptRecovery } from "@ui/pages/chat/components/chat-transcript-recovery.ts";
import {
  createTranscriptRenderDependencies,
  guardChatRenderItems,
  GuardedTranscriptItem,
  trackTranscriptRenderDependencies,
  transcriptContextDependencies,
} from "@ui/pages/chat/components/chat-transcript-render-guard.ts";
import type {
  ChatTranscriptSession,
  TranscriptHeader,
} from "@ui/pages/chat/components/chat-transcript-session.ts";
import type {
  TranscriptGroupOptions,
  TranscriptHeaderView,
  TranscriptProps,
  TranscriptRowView,
  TranscriptStreamOptions,
} from "../engine/transcript-props";
import { layerProps } from "./layer-props";
import { projectRealtimeConversation } from "./realtime-conversation";
import { createTranscriptStreamSource } from "./transcript-stream-source";

export type TranscriptProjectionContext = {
  locale: string;
  search: Readonly<TranscriptSearchQuery & { open: boolean }>;
  automations?: AutomationProjection;
  /** The transcript is on screen: spoken words and expansions are followed. */
  transcriptPresented: () => boolean;
  documentVisible: Signal<boolean>;
};

export type TranscriptProjection = {
  readonly isDirectThread: boolean;
  /** Messages that wait for the connection, to announce that they are not sent yet. */
  readonly pendingDeliveryKeys: readonly string[];
  readonly positionIndex: ChatPositionIndex;
  readonly isEmpty: boolean;
  /** Tracked: a reply that is being written can still get a match. */
  noSearchMatches(): boolean;
  readonly isLoading: boolean;
  readonly showLoadingSkeleton: boolean;
  readonly searchOpen: boolean;
  /** Gives the rows to the engine. The element is the same for the whole session. */
  renderRows(header: { view: TranscriptHeaderView; height: number } | null): HTMLDivElement;
};

/**
 * Turns the state of a pane into the rows of its transcript. Angular version of
 * ui/src/pages/chat/components/chat-transcript-projection.ts; the order of the steps matters,
 * because they share the expansion state of the session.
 *
 * Call it in an effect. It tracks every signal that `props` reads, except the text of the reply
 * that is being written: that one only notifies its own row.
 */
export function projectTranscript(
  props: TranscriptProps,
  transcript: ChatTranscriptSession,
  context: TranscriptProjectionContext,
): TranscriptProjection {
  const { search, locale, automations: projectAutomations } = context;
  const state = getTranscriptState(props.paneId);
  const { actions, dependencies: actionDependencies } = createTranscriptActions(
    state.transcriptRenderContext,
    props,
  );
  const actionProps = layerProps(props, actions);
  // ui/src builds this type from .tsx files, so here it accepts everything: `props` is checked
  // against TranscriptProps instead.
  const source: ChatThreadProps = props;
  const actionSource: ChatThreadProps = actionProps;
  const recordedStopNames = indexRecordedSubagentStopNames(props.messages);
  const recordedStopNamesKey = JSON.stringify([...recordedStopNames]);
  const contextGrowth = indexContextGrowth(props.messages);
  const subagentActions = layerProps(actionProps, {
    recordedStopNames,
    onOpenSession: actions.onOpenSessionLink
      ? (sessionKey: string) => {
          const agentId = parseAgentSessionKey(sessionKey)?.agentId;
          if (agentId) {
            actions.onOpenSessionLink?.({ sessionKey, agentId });
          }
        }
      : undefined,
  });
  const asyncQuestionGeneration = state.asyncQuestionGeneration;
  const realtimeConversation = projectRealtimeConversation(props, context.transcriptPresented);
  const { asyncQuestions, selectedSession: activeSession } = props;
  const activeRunIds = activeSession?.hasActiveRun ? activeSession.activeRunIds : undefined;
  const { showOwnSenderName, replyPeople } = resolveTranscriptParticipants(source);
  const mediaPolicyKey = assistantMediaPolicyKey(activeSession, props.mediaPolicyEpoch);
  const { showReasoning, reasoning } = projectChatReasoning(props);
  const assistantIdentity = resolveTranscriptAssistantIdentity(source);
  const searchFiltering = search.open && Boolean(search.query.trim());
  const expandedAssistantMessages = transcript.expandedAssistantMessages;
  const recovery = projectTranscriptRecovery(expandedAssistantMessages, actionSource);
  const subagents = projectSubagentStatus(actionProps, searchFiltering);
  const yieldWaitReasons =
    activeSession &&
    !activeSession.archived &&
    !activeSession.hasActiveRun &&
    !props.runActive &&
    !props.runWorking &&
    !searchFiltering
      ? activeSession.yieldWaitReasons
      : undefined;
  const chatItemsInput = {
    paneId: props.paneId,
    sessionKey: props.sessionKey,
    archiveNotice: buildChatArchiveNotice(props.transcriptMetadata ?? activeSession),
    runId: props.runId ?? null,
    soleActiveRunId: activeRunIds?.length === 1 ? activeRunIds[0] : undefined,
    compactionStatus: props.compactionStatus,
    locale,
    messages: props.messages,
    toolMessages: props.toolMessages,
    projectAutomations,
    guardianNotices: props.guardianNotices,
    liveContextHandoff: props.contextHandoff,
    fallbackRunError: props.fallbackRunError,
    streamSegments: props.streamSegments,
    get stream() {
      return props.stream ?? null;
    },
    reasoning,
    showReasoning,
    streamStartedAt: props.streamStartedAt,
    queue: props.queue,
    initialTurnId: props.initialTurnId,
    pendingInputs: props.pendingInputs,
    canResend: props.canResend,
    workerSetupPending: ["requested", "provisioning", "syncing", "starting"].includes(
      activeSession?.placement?.state ?? "",
    ),
    workspaceSyncPendingRunIds:
      (activeSession?.placement?.state === "active" ||
        activeSession?.placement?.state === "draining") &&
      activeSession.placement.workspaceResultReconciling === true
        ? activeSession.activeRunIds
        : undefined,
    showToolCalls: props.showToolCalls,
    persistCommentary: props.persistCommentary,
    revealedMessageKeys: props.replyMessageAccess?.revealedMessageKeys,
    runWorking: Boolean(props.runWorking),
    runFinalizing: props.runFinalizing,
    runFinishing: props.runFinishing,
    runActive: Boolean(props.runActive),
    subagentWait: subagents.placedWait,
    questionPrompts: props.questionPrompts,
    loading: props.loading,
    replyPeople,
    replyLocalPerson: localParticipantIdentityKey(props.userId),
    searchOpen: search.open,
    searchQuery: search,
    skillCommands: searchFiltering ? props.skillCommands : undefined,
    messageRecovery: searchFiltering
      ? {
          messages: expandedAssistantMessages,
          revision: recovery.revision,
          agentId: props.fullMessageAgentId,
          displayFacts: props.displayFacts,
          canFetchFullMessage: Boolean(props.loadFullAssistantMessage),
        }
      : undefined,
  } satisfies Parameters<typeof buildCachedChatItems>[0];
  const { snapshot, live, resolveLiveStream, liveReplyMissesSearch } = createTranscriptStreamSource(
    chatItemsInput,
    searchFiltering,
    context.documentVisible,
  );
  const chatItems = snapshot.items;
  const activeInputRunId =
    props.runActive && !props.runFinishing
      ? (props.runId ?? chatItemsInput.soleActiveRunId)
      : undefined;
  const pendingSteerForMessage = createPendingSteerLookup(props.pendingInputs, props.messages);
  const {
    workingIndicator,
    activityRunId,
    activityGroupKey,
    runningActivityGroupKey,
    runOutputTokens,
  } = projectTranscriptActivity(chatItems, source, pendingSteerForMessage);
  const expandedToolCards = getExpandedToolCards(props.sessionKey);
  const expandedUserMessages = getExpandedUserMessages(props.sessionKey);
  const transcriptChainOptions = {
    sessionKey: props.sessionKey,
    messages: props.messages,
    activeRunId: props.runActive || props.runWorking ? props.runId : null,
    activeRunIds,
    runWorking: Boolean(props.runWorking),
    searchActive: searchFiltering,
    showToolCalls: props.showToolCalls,
    bubbleMode: props.chatBubbleMode === true,
    session: props.transcriptMetadata ?? activeSession,
  };
  const transcriptChain = projectTranscriptChain(chatItems, transcriptChainOptions);
  const { collapsedItems, transcriptItems, continuations } = transcriptChain;
  if (state.observedWorkRun?.sessionKey !== props.sessionKey) {
    state.observedWorkRun = undefined;
  }
  if (state.readerExpandedWork?.sessionKey !== props.sessionKey) {
    state.readerExpandedWork = undefined;
  }
  const completedWork =
    state.observedWorkRun &&
    transcriptChain.workGroups.find(
      (work) =>
        work.replyRunId === state.observedWorkRun?.runId ||
        work.groups.some((group) => group.runId === state.observedWorkRun?.runId),
    );
  if (completedWork) {
    if (
      !transcript.canFollowEnd &&
      getExplicitToolExpansion(expandedToolCards, completedWork.key) === undefined
    ) {
      state.readerExpandedWork = {
        sessionKey: props.sessionKey,
        keys: new Set([...(state.readerExpandedWork?.keys ?? []), completedWork.key]),
      };
    }
    state.observedWorkRun = undefined;
  } else if (!props.loading && (props.runWorking || props.runActive) && props.runId) {
    state.observedWorkRun = { sessionKey: props.sessionKey, runId: props.runId };
  }

  syncToolCardExpansionState(
    props.sessionKey,
    chatItems,
    Boolean(props.autoExpandToolCalls),
    searchFiltering || !props.showToolCalls,
    props.inlineCommands,
    transcriptItems,
    props.chatBubbleMode === true,
  );
  const replyNavigationId = props.replyMessageAccess?.navigationId;
  if (replyNavigationId) {
    expandReplyTargetWork(
      transcriptItems,
      expandedToolCards,
      replyNavigationId,
      props.replyMessageAccess?.revealedMessageKeys,
    );
  }
  const readerExpandedWork = state.readerExpandedWork?.keys;
  const isWorkExpanded = (key: string) =>
    getExplicitToolExpansion(expandedToolCards, key) ??
    Boolean(readerExpandedWork?.has(key) || expandedToolCards.get(key));
  const {
    messageRowKeysById,
    transcriptMessageKeys,
    unpersistedUsers,
    loadedReplySources,
    positionIndex,
    rows,
    liveItem,
  } = projectTranscriptIndex(transcriptChain, expandedToolCards, source, readerExpandedWork);
  const questionPrompts = indexQuestionPrompts(props.questionPrompts);
  const toolExpanded = (id: string, card?: ToolCard) =>
    props.inlineCommands?.readInlineToolExpansion(expandedToolCards, id, card) ??
    expandedToolCards.get(id);
  const toggleToolCardExpanded = (id: string, expanded?: boolean) =>
    toggleExpansionState(expandedToolCards, id, expanded);
  const showingSearchResults = searchFiltering && !props.loading;
  const noSearchHistoryRows =
    showingSearchResults && transcriptItems.every((item) => item.kind === "stream-run");
  const hasTypingActors = (props.typingActors?.length ?? 0) > 0;
  const isEmpty =
    transcriptItems.length === 0 &&
    !props.loading &&
    !subagents.wait &&
    !yieldWaitReasons?.length &&
    !hasTypingActors &&
    !realtimeConversation.hasEntries() &&
    (!props.historyPagination?.hasMore || search.open);
  const { isDirectThread, avatarPlacement } = resolveTranscriptAvatarPlacement(source, chatItems);
  transcript.layout.configureRows(props, avatarPlacement, searchFiltering || recovery.revision > 0);
  const isLoading = props.loading && transcriptItems.length === 0 && !hasTypingActors;
  const showLoadingSkeleton = isLoading && props.selectedSession?.hasMessages === true;
  transcript.layout.ready &&= isEmpty;
  const presented =
    typeof props.presented === "object" ? props.presented.isPresented() : (props.presented ?? true);
  const threadContextWindow =
    props.transcriptMetadata?.contextTokens ??
    activeSession?.contextTokens ??
    props.sessions?.defaults?.contextTokens ??
    null;
  const lastTranscriptItem =
    transcriptChain.live?.transcriptIndex === transcriptItems.length - 1
      ? liveItem
      : transcriptItems.at(-1);
  const tailStatusOwner =
    lastTranscriptItem?.kind === "agent-run-frame" &&
    lastTranscriptItem.outcome.kind === "completed" &&
    lastTranscriptItem.outcome.actionOwner !== null
      ? lastTranscriptItem
      : lastTranscriptItem?.kind === "group" &&
          assistantGroupCanOwnActiveRunStatus(lastTranscriptItem)
        ? lastTranscriptItem
        : null;
  const latestAssistantItemKey =
    !props.runActive &&
    !props.runWorking &&
    !searchFiltering &&
    tailStatusOwner &&
    (tailStatusOwner.kind !== "group" || !tailStatusOwner.isStreaming)
      ? tailStatusOwner.key
      : null;
  const sharedMessageRenderOptions = createTranscriptMessageOptions(
    props,
    actions,
    state.transcriptRenderContext,
    {
      resolveLiveStream,
      interruptedRunIds: transcriptChain.interruptedRunIds,
      resolveReplyPreview: createReplyPreviewResolver(loadedReplySources, props),
      presented,
      handoffSessionLinks: subagents.links,
      agentId: props.currentAgentId ?? props.fullMessageAgentId,
      mediaPolicyKey,
      showAssistantAvatar: avatarPlacement === "gutter",
      bubbleMode: props.chatBubbleMode === true && !searchFiltering,
      contextGrowth,
    },
  );
  const bubbleActivityGroupKey =
    props.showToolCalls && !props.waitingApproval && props.retryAt === undefined && !subagents.wait
      ? runningActivityGroupKey
      : undefined;
  const messageDisclosures = {
    isUserMessageExpanded: (messageId: string) => expandedUserMessages.get(messageId) ?? false,
    onToggleUserMessageExpanded: (messageId: string) => {
      toggleExpansionState(expandedUserMessages, messageId);
    },
  };
  const saved = readModelFallbackNotice(transcriptChain.fallback?.source);
  const fallbackModel = props.runWorking && props.runId ? props.fallbackModel : undefined;
  const recorded = fallbackModel && transcriptChain.recordedBackups?.has(fallbackModel);
  const attempting =
    fallbackModel && !recorded && props.startupLabel
      ? `${props.startupLabel}: ${fallbackModel}`
      : undefined;
  const startupLabel =
    recorded && !props.fallbackWaiting ? undefined : (attempting ?? props.startupLabel);
  const streamGroupOptions = {
    ...sharedMessageRenderOptions,
    branding: props.branding,
    bubbleActivityActive: bubbleActivityGroupKey !== undefined,
    assistant: assistantIdentity,
    startupLabel,
    retryAt: props.retryAt,
    waitingApproval: props.waitingApproval,
    waitingSubagents: subagents.wait
      ? {
          ...subagents.wait,
          startedAt: workingIndicator?.request?.askedAt ?? subagents.wait.startedAt,
        }
      : undefined,
    runningSubagents: subagents.running,
    onOpenSubagents: subagents.listed ? actions.onOpenSubagents : undefined,
    runOutputTokens,
    questionPrompts,
    ...messageDisclosures,
  } satisfies TranscriptStreamOptions;
  const renderGroupOptions = (item: MessageGroup): TranscriptGroupOptions => {
    const continuation = continuations.get(item.key);
    return {
      ...sharedMessageRenderOptions,
      activeInputRunId,
      pendingSteer: pendingSteerForMessage,
      onSteerNow: actions.onSteerNow,
      messageReactions: props.messageReactions,
      onReact: props.onReact,
      showReasoning,
      showToolCalls: props.showToolCalls,
      inlineCommands: props.inlineCommands,
      activityRunId,
      activityGroupKey,
      bubbleActivityGroupKey,
      isToolMessageExpanded: toolExpanded,
      isToolMessageExplicitlyExpanded: (id) =>
        getExplicitToolExpansion(expandedToolCards, id) === true,
      onToggleToolMessageExpanded: toggleToolCardExpanded,
      ...messageDisclosures,
      loadFullAssistantMessage: actions.loadFullAssistantMessage ?? undefined,
      getAssistantMessageExpansion: recovery.get,
      onToggleAssistantMessageExpanded: recovery.expand,
      isToolExpanded: (id: string, card?: ToolCard) => toolExpanded(id, card) ?? false,
      onToggleToolExpanded: toggleToolCardExpanded,
      subagents: subagentActions,
      assistantName: props.assistantName,
      assistantAvatar: assistantIdentity.avatar,
      assistantTextAvatar: assistantIdentity.textAvatar,
      agents: props.agents,
      senderAgentAvatars: props.senderAgentAvatars,
      mainKey: props.mainKey,
      basePath: props.basePath,
      userId: props.userId ?? null,
      userName: props.userName ?? null,
      showOwnSenderName,
      userAvatar: props.userAvatar ?? null,
      channelAvatar: props.channelAvatar,
      onRetryQueuedMessage: actions.onRetryQueuedMessage,
      connected: props.connected,
      onDiscardQueuedMessage: actions.onDiscardQueuedMessage,
      queuedMessageAction: props.queuedMessageAction,
      personActivity: actions.personActivity,
      avatarPlacement,
      contextWindow: threadContextWindow,
      ...transcriptRewindOptions(item, actionSource),
      activeContinuation: continuation
        ? { parts: continuation, options: streamGroupOptions }
        : undefined,
      turnDurations: transcriptChain.runDurations,
      latestAssistant: item.key === latestAssistantItemKey,
      searchResult: searchFiltering,
    };
  };
  const workingUsageKey = JSON.stringify([
    runOutputTokens,
    subagents.statusKey,
    presented,
    bubbleActivityGroupKey,
  ]);
  const liveStatusSignature = createLiveStatusSignature(
    workingUsageKey,
    transcriptChain.runDurations,
    latestAssistantItemKey,
    continuations,
    searchFiltering,
  );
  const appliedBranding = currentThemeBranding();
  trackTranscriptRenderDependencies(state, [
    locale,
    props.branding?.mascot,
    props.branding?.brandIcon,
    props.branding?.workingIndicator,
    props.branding?.avatarHat,
    props.branding?.artwork,
    props.branding?.workingPhrases,
    appliedBranding.mascot,
    appliedBranding.brandIcon,
    appliedBranding.workingIndicator,
    appliedBranding.artwork,
    appliedBranding.avatarHat,
    expandedToolCards,
    getExpansionStateVersion(expandedToolCards),
    readerExpandedWork,
    expandedUserMessages,
    getExpansionStateVersion(expandedUserMessages),
    expandedAssistantMessages,
    recovery.revision,
    ...actionDependencies,
    props.sessionKey,
    avatarPlacement,
    props.boardProvider,
    props.boardProvider?.canPinWidgets,
    props.boardProvider?.canPinMcpApps,
    props.fullMessageAgentId,
    Boolean(props.loadFullAssistantMessage),
    showReasoning,
    props.showToolCalls,
    props.inlineCommands,
    props.chatBubbleMode,
    Boolean(props.runActive),
    [...transcriptChain.interruptedRunIds].join(" "),
    activityRunId,
    activityGroupKey,
    Boolean(props.runWorking),
    Boolean(props.runFinalizing),
    activeInputRunId,
    startupLabel,
    props.retryAt,
    Boolean(props.waitingApproval),
    props.questionPrompts,
    state.asyncQuestionRevision,
    props.asyncQuestions?.historyKey,
    Boolean(props.autoExpandToolCalls),
    props.assistantName,
    assistantIdentity.avatar,
    assistantIdentity.textAvatar,
    props.currentAgentId,
    props.agents,
    props.senderAgentAvatars,
    props.mainKey,
    props.userId,
    props.userName,
    showOwnSenderName,
    props.userAvatar,
    ...channelSenderAvatarMemoKey(props.channelAvatar),
    props.resourceBasePath,
    props.basePath,
    props.sessionPublicOrigin,
    mediaPolicyKey,
    props.assistantAttachmentAuthToken,
    props.mediaOwner,
    props.mediaReadAllowed,
    props.connectionEpoch,
    props.canvasPluginSurfaceUrl,
    props.embedSandboxMode ?? "scripts",
    props.allowExternalEmbedUrls ?? false,
    props.fetchLinkFavicon,
    props.pluginToolIcons,
    threadContextWindow,
    Boolean(props.onSetReply),
    props.messageReactions,
    props.onReact,
    Boolean(props.asyncQuestions?.submit),
    Boolean(props.onRetryQueuedMessage),
    Boolean(props.onSteerNow),
    props.connected,
    Boolean(props.onDiscardQueuedMessage),
    props.queuedMessageAction?.id,
    props.queuedMessageAction?.label,
    props.queuedMessageAction?.onAction,
    props.queuedMessageAction?.onDiscard,
    props.replyMessageAccess?.navigationId ?? "",
  ]);
  transcript.entryAnimations.project(chatItems);
  transcript.syncMessageRows(messageRowKeysById, transcriptMessageKeys, {
    messages: props.messages,
    search: search.open ? { query: search.query.trim(), empty: noSearchHistoryRows } : null,
  });
  const contentRows: PlacedContentRow[] = [];
  const appendContent = (key: string, content: TranscriptRowView, after?: string | null) =>
    contentRows.push({
      kind: "content",
      key,
      content: new GuardedTranscriptItem([content], content),
      after,
    });
  for (const { afterMessageId, content } of realtimeConversation.blocks()) {
    appendContent(
      afterMessageId === undefined ? "realtime-talk" : `realtime-talk:${afterMessageId ?? ""}`,
      content,
      afterMessageId ? messageRowKeysById.get(afterMessageId) : afterMessageId,
    );
  }
  if (subagents.wait && !subagents.placedWait && !searchFiltering) {
    appendContent("waiting-subagents", {
      kind: "wait",
      sessionKey: props.sessionKey,
      wait: subagents.wait,
      options: streamGroupOptions,
    });
  }
  if (yieldWaitReasons?.includes("background-command")) {
    appendContent("waiting-background-process", {
      kind: "status",
      reason: "background-command",
    });
  }
  if (yieldWaitReasons?.includes("message")) {
    appendContent("waiting-message", { kind: "status", reason: "message" });
  }
  if (props.typingActors?.length) {
    appendContent("presence:typing", {
      kind: "typing",
      actors: props.typingActors,
      avatarPlacement,
      overflow: props.typingOverflow,
    });
  }
  const transcriptRows = projectTranscriptRows(rows, contentRows, !searchFiltering);
  const renderDependencies = createTranscriptRenderDependencies(
    state.transcriptRenderDependencies,
    (item) => {
      const groups = chatItemGroups(item);
      const hasTools = groups.some((group) =>
        group.messages.some(({ message }) => extractToolCardsCached(message).length > 0),
      );
      const readsRoster = hasTools || groups.some(groupReadsHandoffRoster);
      const hasQuestions =
        asyncQuestions &&
        groups.some((group) => group.messages.some(({ message }) => readAsyncQuestions(message)));
      return [
        liveStatusSignature(item),
        item.kind === "stream" || item.key === liveItem?.key ? resolveLiveStream : undefined,
        ...transcriptContextDependencies(item, loadedReplySources, source, presented),
        ...(pendingSteerForMessage
          ? groups.flatMap((group) =>
              group.messages.map(({ message }) => pendingSteerForMessage(message)),
            )
          : []),
        hasQuestions ? asyncQuestions : undefined,
        hasQuestions ? asyncQuestions.drafts : undefined,
        hasQuestions ? asyncQuestionGeneration : undefined,
        hasTools ? presented : undefined,
        hasTools ? sharedMessageRenderOptions.toolMessageSource : undefined,
        hasTools ? props.retainGroupedToolOutput : undefined,
        readsRoster ? subagents.rowsKey : undefined,
        hasTools ? recordedStopNamesKey : undefined,
        hasTools
          ? groups
              .flatMap((group) =>
                group.messages.flatMap(({ message }) =>
                  extractToolCardsCached(message).map(
                    (card) => contextGrowth.get(card.callId ?? "")?.tokens,
                  ),
                ),
              )
              .join(",")
          : undefined,
      ];
    },
  );
  const renderItem = guardChatRenderItems(
    renderDependencies,
    (item): TranscriptRowView | undefined => {
      if (item.kind === "system-event-group") {
        return { kind: "system-events", item };
      }
      if (item.kind === "group") {
        return { kind: "group", group: item, options: renderGroupOptions(item) };
      }
      if (item.kind === "stream-run" || item.kind === "question") {
        return item.kind === "question"
          ? { kind: "stream", parts: [item], options: { questionPrompts } }
          : { kind: "stream", parts: item.parts, options: streamGroupOptions };
      }
      if (item.kind === "work-group") {
        const workExpanded = isWorkExpanded(item.key);
        return {
          kind: "work",
          item,
          options: {
            expanded: workExpanded,
            bubbleMode: props.chatBubbleMode === true && !searchFiltering,
            onToggle: () => toggleToolCardExpanded(item.key, workExpanded),
          },
        };
      }
      if (item.kind === "activity-run") {
        const firstGroup = item.groups[0];
        if (!firstGroup) {
          return undefined;
        }
        return {
          kind: "activity",
          groups: item.groups,
          options: renderGroupOptions(firstGroup),
          presentation: "standalone",
        };
      }
      if (item.kind === "agent-run-frame") {
        return {
          kind: "frame",
          frame: item,
          options: {
            basePath: props.basePath,
            sessionPublicOrigin: props.sessionPublicOrigin,
            streamOptions: streamGroupOptions,
            renderGroupOptions,
            partDependencies: renderDependencies,
            isWorkExpanded,
            onToggleWork: toggleToolCardExpanded,
          },
        };
      }
      if (item.kind === "divider") {
        return { kind: "divider", item };
      }
      if (item.kind === "notice") {
        return {
          kind: "notice",
          item,
          modelCatalog: props.modelCatalog,
          presented,
          onPermissionRetry: actions.onPermissionRetry,
          onOpenHelper: item.helperSessionKey ? subagentActions.onOpenSession : undefined,
          recovery: props,
        };
      }
      return undefined;
    },
  );
  state.transcriptRenderContext.threadMediaMessages = snapshot.threadMediaMessages;
  state.transcriptRenderContext.onSetReply = props.onSetReply;
  state.transcriptRenderContext.onOpenReply = (replyToId) => {
    const targetChain = searchFiltering
      ? projectTranscriptChain(
          buildCachedChatItems({ ...chatItemsInput, searchOpen: false, searchQuery: undefined }),
          {
            ...transcriptChainOptions,
            searchActive: false,
            session: activeSession,
          },
        )
      : transcriptChain;
    const targetSources =
      targetChain === transcriptChain
        ? loadedReplySources
        : projectTranscriptIndex(targetChain, expandedToolCards, source, readerExpandedWork)
            .loadedReplySources;
    const loaded = targetSources.has(replyToId);
    if (loaded) {
      expandReplyTargetWork(targetChain.transcriptItems, expandedToolCards, replyToId);
    }
    if (searchFiltering) {
      state.search.close();
    }
    if (props.replyMessageAccess) {
      props.replyMessageAccess.open(replyToId);
    } else if (loaded) {
      if (searchFiltering) {
        queueMicrotask(() => transcript.revealMessage(replyToId));
      } else {
        transcript.revealMessage(replyToId);
      }
    }
  };
  const renderRow = (row: TranscriptRow<SystemEventRenderItem>) =>
    row.kind === "item"
      ? renderItem(row.key === liveItem?.key ? liveItem : row.item)
      : (contentRows.find((content) => content.key === row.key)?.content ?? row.content);
  return {
    isDirectThread,
    pendingDeliveryKeys: unpersistedUsers.flatMap(({ message, key }) =>
      userMessageDelivery(message, pendingSteerForMessage, activeInputRunId).pendingDelivery
        ? [key]
        : [],
    ),
    positionIndex: showLoadingSkeleton
      ? { markers: [], markerIdsByMessageId: new Map() }
      : {
          ...positionIndex,
          resolveLiveMessage: (message: unknown) =>
            message === transcriptChain.live?.message
              ? (live().prepared?.message ?? message)
              : message,
        },
    isEmpty,
    noSearchMatches: () =>
      noSearchHistoryRows && (transcriptItems.length === 0 || liveReplyMissesSearch()),
    isLoading,
    showLoadingSkeleton,
    searchOpen: search.open,
    renderRows(header) {
      const announce =
        props.announceTranscript !== false && !search.open && !props.loading && !props.restoring;
      const visible = props.transcriptVisible ?? true;
      transcript.layout.ready = !props.loading;
      const announcement = {
        reply: latestTranscriptAnnouncement(
          collapsedItems,
          liveItem,
          activeSession?.createdSurface === "side-chat",
        ),
        fallback: transcriptChain.fallback,
        attempt:
          attempting && fallbackModel && props.runId
            ? { runId: props.runId, model: fallbackModel, text: attempting }
            : undefined,
        saved,
        messages: props.messages,
      };
      // The engine passes the view of the header on as it is, to the frame that shows it.
      const row: TranscriptHeader | null = header && {
        content: header.view,
        height: header.height,
      };
      // The rows read their signals when they render, not here.
      return untracked(() =>
        transcript.render(
          transcriptRows,
          renderRow,
          announcement,
          announce,
          row,
          visible,
          props.applicationContext,
        ),
      );
    },
  };
}
