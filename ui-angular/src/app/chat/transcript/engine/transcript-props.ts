import type { TemplateRef } from "@angular/core";
import type { MessageReactionSummary } from "@openclaw/gateway-protocol";
import type { ChatPendingInputsPage } from "@openclaw/gateway-protocol/schema/logs-chat";
import type { ThemeBranding } from "@openclaw/gateway-protocol/theme";
import type { RunFailureNotice } from "@openclaw-src/shared/run-failure-notice.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type {
  AgentsListResult,
  GatewaySessionRow,
  ModelCatalogEntry,
  SessionsListResult,
} from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { QuestionPrompt } from "@ui/app/question-prompt.ts";
import type { MarkdownFileLinkTarget } from "@ui/components/markdown-file-links.ts";
import type { SessionLinkTarget } from "@ui/components/markdown-session-links.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import type { ChannelSenderAvatarSource } from "@ui/lib/chat/channel-sender-avatar.ts";
import type {
  ChatAttachment,
  ChatGuardianNotice,
  ChatItem,
  ChatQueueItem,
  ChatRunError,
  ChatSelectionSource,
  ChatStreamSegment,
  MessageGroup,
} from "@ui/lib/chat/chat-types.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import type { UiSessionDefaultsHost } from "@ui/lib/sessions/session-key.ts";
import type {
  AgentRunFrameRenderItem,
  chatItemGroups,
} from "@ui/pages/chat/chat-agent-run-grouping.ts";
import type { InlineCommandPresentation } from "@ui/pages/chat/chat-inline-command-presentation.ts";
import type { AssistantMessageExpansionState } from "@ui/pages/chat/chat-message-recovery.ts";
import type { PendingSteer } from "@ui/pages/chat/chat-pending-inputs.ts";
import type { ChatToolMessageSource } from "@ui/pages/chat/chat-run-presentation.ts";
import type { SubagentRoster } from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ChatState } from "@ui/pages/chat/chat-state-contract.ts";
import type { ChatSubagentWait } from "@ui/pages/chat/chat-subagent-wait.ts";
import type { SystemEventRenderItem } from "@ui/pages/chat/chat-system-event-grouping.ts";
import type { ChatTranscriptMetadata } from "@ui/pages/chat/chat-transcript-metadata.ts";
import type {
  ChatTypingActorView,
  ChatTypingOverflow,
} from "@ui/pages/chat/chat-typing-presence.ts";
import type {
  GroupedMessageOptions,
  MessageRenderOptions,
} from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import type { MessageReplyTarget } from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import type { MessageReactionOptions } from "@ui/pages/chat/components/chat-message-reaction-model.ts";
import type { ReplyLine } from "@ui/pages/chat/components/chat-reply-attribution.ts";
import type { ReplyMessageStatus } from "@ui/pages/chat/components/chat-reply-preview.ts";
import type { ReplyPreviewLookup } from "@ui/pages/chat/components/chat-reply-preview.types.ts";
import type {
  SidebarContent,
  SidebarFullMessageLoader,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { WidgetCommentEditorScope } from "@ui/pages/chat/components/widget-comment-intent.ts";
import type { RealtimeTalkConversationEntry } from "@ui/pages/chat/talk/conversation-state.ts";
import type {
  ChatContextHandoff,
  ChatReasoning,
  CompactionStatus,
  RunOutputUsage,
} from "@ui/pages/chat/tool-stream-contract.ts";
import type { ModelProviderSettingsAction } from "@ui/pages/model-providers/settings-action.ts";

// ui/src keeps some of these types in .tsx files, for which the generated declarations have only
// `any`. They are written out here so that the transcript and its later views stay type-checked.

type GroupMessage = MessageGroup["messages"][number];

/** Actions of a message that is still queued or being sent. */
export type TranscriptSendActions = {
  onSteerNow?: (runId: string) => void;
  connected?: boolean;
  onRetryQueuedMessage?: (id: string) => void;
  onDiscardQueuedMessage?: (id: string) => void;
  queuedMessageAction?: {
    id: string;
    label?: string;
    waitingForPlacement?: boolean;
    onAction?: () => void;
    onDiscard?: () => void;
  };
};

/** The "show earlier messages" row above the transcript. */
export type TranscriptHistoryPagination = {
  hasMore: boolean;
  loading: boolean;
  connected?: boolean;
  error?: string | null;
  onShowEarlier: () => void;
  /** Loads one page for a search. False when nothing was added. */
  onSearchEarlier?: () => Promise<boolean>;
};

export type TranscriptReplyAccess = {
  revision: number;
  revealedMessageKeys?: ReadonlySet<string>;
  navigationId: string | null;
  read: (messageId: string) => unknown;
  status?: (messageId: string) => ReplyMessageStatus | undefined;
  open: (messageId: string) => void;
};

export type TranscriptSelectionHandler = (
  selection: ChatSelectionSource,
  anchorRect: DOMRect,
) => void;

/** Everything a pane gives to its transcript: `ChatThreadProps` of ui/src without its elements. */
export type TranscriptProps = Omit<
  MessageRenderOptions,
  | "onOpenReply"
  | "replyNavigationId"
  | "sessionKey"
  | "presented"
  | "agentId"
  | "mediaPolicyKey"
  | "getThreadMediaMessages"
  | "onOpenWorkspaceFile"
> &
  TranscriptSendActions &
  SubagentRoster & {
    paneId: string;
    sessionKey: string;
    /** The whole pane is on screen. */
    presented?: PresentationValue;
    /** The transcript is on screen; false while another view covers it. */
    transcriptVisible?: PresentationValue;
    applicationContext?: ApplicationContext;
    gatewayClient?: GatewayBrowserClient | null;

    selectedSession: GatewaySessionRow | undefined;
    transcriptMetadata?: ChatTranscriptMetadata;
    sessions: SessionsListResult | null;
    sessionHost?: UiSessionDefaultsHost | null;
    currentAgentId?: string;
    agents?: AgentsListResult["agents"];
    assistantName: string;
    assistantAvatar: string | null;
    assistantAvatarUrl?: string | null;
    assistantAvatarSource?: string | null;
    senderAgentAvatars?: ReadonlyMap<string, string | null>;
    mainKey?: string;
    userId?: string | null;
    userName?: string | null;
    userAvatar?: string | null;
    channelAvatar?: ChannelSenderAvatarSource;
    branding?: ThemeBranding;
    modelCatalog?: ModelCatalogEntry[];
    basePath?: string;
    sessionPublicOrigin?: string;

    loading: boolean;
    restoring?: boolean;
    initialSubmission?: boolean;
    routeLoadingSkeleton?: boolean;
    announceTranscript?: boolean;
    historyPagination?: TranscriptHistoryPagination;
    historyState?: ChatState;

    messages: unknown[];
    toolMessages: unknown[];
    toolMessageSource?: ChatToolMessageSource;
    guardianNotices?: ChatGuardianNotice[];
    contextHandoff?: ChatContextHandoff | null;
    streamSegments: ChatStreamSegment[];
    reasoning?: ChatReasoning | null;
    stream: string | null;
    streamStartedAt: number | null;
    runId?: string | null;
    runUsageById?: ReadonlyMap<string, RunOutputUsage>;
    queue: ChatQueueItem[];
    initialTurnId?: string;
    pendingInputs?: ChatPendingInputsPage["items"];
    canResend?: boolean;
    questionPrompts?: readonly QuestionPrompt[];
    readRealtimeTalkConversation?: () => readonly RealtimeTalkConversationEntry[];
    typingActors?: readonly ChatTypingActorView[];
    typingOverflow?: ChatTypingOverflow;

    chatBubbleMode?: boolean;
    showThinking: boolean;
    showToolCalls: boolean;
    autoExpandToolCalls?: boolean;
    inlineCommands?: InlineCommandPresentation;
    persistCommentary?: boolean;
    mediaPolicyEpoch?: number;

    compactionStatus?: CompactionStatus | null;
    runWorking?: boolean;
    runFinalizing?: boolean;
    runFinishing?: boolean;
    waitingApproval?: boolean;
    startupLabel?: string;
    fallbackModel?: string;
    fallbackWaiting?: boolean;
    fallbackRunError?: ChatRunError;
    failureActionsRunId?: string;
    failureRetirement?: (runId: string) => "inline" | "hidden" | undefined;
    retryAt?: number;
    retryTimer?: {
      runId?: string;
      prepare: (
        runId: string,
        resetAt: number,
        retry: () => void,
        automatic?: boolean,
      ) => (() => void) | undefined;
      cancel: () => void;
    };
    onRetryRun?: (runId: string) => void;
    onChooseRunFailureModel?: (runId: string) => void;
    providerFailureContinue?: (notice: RunFailureNotice) => (() => void) | undefined;
    onStartNewSession?: (runId: string, harnessUpdateSummary?: string) => void;
    runFailureModelsAction?: (
      runId: string,
      provider: string,
    ) => ModelProviderSettingsAction | undefined;
    onRefreshRunFailure?: (runId: string) => void;
    onRefresh?: () => void | Promise<unknown>;
    readUsageLimitDetails?: (runId: string | undefined) => (() => void) | undefined;
    onDismissPendingInput?: (inputId: string) => void;

    fullMessageAgentId?: string;
    loadFullAssistantMessage?: SidebarFullMessageLoader | null;
    replyMessageAccess?: TranscriptReplyAccess;
    messageReactions?: ReadonlyMap<string, MessageReactionSummary[]>;
    onReact?: (messageId: string, emoji: string, remove: boolean) => void;
    onSetReply?: (target: MessageReplyTarget) => void;
    onRewindMessage?: (entryId: string) => Promise<boolean> | boolean;
    onForkMessage?: (entryId: string) => Promise<void> | void;
    onFocusComposer?: () => void;

    onOpenSidebar?: (content: SidebarContent) => void;
    onOpenWorkspaceFile?: (target: MarkdownFileLinkTarget) => void;
    onOpenManagedArtifact?: (href: string) => boolean;
    workspaceFileLinkScope?: string;
    onWorkspaceFileLinks?: (links: HTMLElement[]) => void;
    onOpenSessionLink?: (target: SessionLinkTarget) => void;
    onOpenSubagent?: (sessionKey: string) => void;
    onOpenSubagents?: (focus?: boolean) => void;
    onNavigate?: ApplicationContext["navigate"];
    personActivity?: PersonActivityRouting;

    commentAttachments?: readonly ChatAttachment[];
    commentsDisabled?: boolean;
    onAddToChat?: (
      selection: ChatSelectionSource,
      anchorRect: DOMRect,
      widget?: WidgetCommentEditorScope,
    ) => void;
    resolveHomeAgentSelection?: (
      sourceNode?: Node | null,
    ) => TranscriptSelectionHandler | undefined;
    onCompanionSelection?: TranscriptSelectionHandler;
    onNewSessionSelection?: (selection: ChatSelectionSource) => void;
  };

export type TranscriptStreamPart = Extract<
  ChatItem,
  { kind: "stream" } | { kind: "reading-indicator" } | { kind: "question" }
>;
export type TranscriptLiveStream = Extract<ChatItem, { kind: "stream" }>;

export type TranscriptStreamOptions = MessageRenderOptions & {
  /** The current text of a part that is still being written. */
  resolveLiveStream?: (part: TranscriptLiveStream) => TranscriptLiveStream;
  resolveReplyPreview?: ReplyPreviewLookup;
  branding?: ThemeBranding;
  bubbleMode?: boolean;
  bubbleActivityActive?: boolean;
  firstBubbleKey?: string | null;
  onReply?: (target: MessageReplyTarget) => void;
  onOpenSidebar?: (content: SidebarContent) => void;
  assistant?: {
    agentId?: string | null;
    name: string;
    avatar: string | null;
    textAvatar?: string | null;
  };
  showAssistantAvatar?: boolean;
  startupLabel?: string;
  retryAt?: number;
  waitingApproval?: boolean;
  waitingSubagents?: ChatSubagentWait;
  runningSubagents?: number;
  onOpenSubagents?: () => void;
  runOutputTokens?: number | null;
  questionPrompts?: ReadonlyMap<string, QuestionPrompt>;
  isUserMessageExpanded?: (messageId: string) => boolean;
  onToggleUserMessageExpanded?: (messageId: string) => void;
};

export type TranscriptGroupOptions = Omit<
  GroupedMessageOptions,
  | "isStreaming"
  | "assistantMessageDisclosure"
  | "messageActions"
  | "entryId"
  | "replyLine"
  | "avatar"
> &
  TranscriptSendActions &
  MessageReactionOptions & {
    frameReplyLine?: ReplyLine;
    frameActionOwner?: GroupMessage | null;
    frameHeader?: boolean;
    frameFooter?: boolean;
    mainKey?: string;
    basePath?: string;
    onOpenSidebar?: (content: SidebarContent) => void;
    loadFullAssistantMessage?: SidebarFullMessageLoader;
    getAssistantMessageExpansion?: (
      messageId: string,
    ) => AssistantMessageExpansionState | undefined;
    onToggleAssistantMessageExpanded?: (messageId: string) => void;
    agents?: AgentsListResult["agents"];
    senderAgentAvatars?: ReadonlyMap<string, string | null>;
    assistantName?: string;
    assistantAvatar?: string | null;
    assistantTextAvatar?: string | null;
    userName?: string | null;
    userAvatar?: string | null;
    channelAvatar?: ChannelSenderAvatarSource;
    showOwnSenderName?: boolean;
    personActivity?: PersonActivityRouting;
    avatarPlacement?: "gutter" | "footer" | "none";
    showAssistantAvatar?: boolean;
    contextWindow?: number | null;
    onReply?: (target: MessageReplyTarget) => void;
    resolveReplyPreview?: ReplyPreviewLookup;
    onRewind?: () => void;
    rewindDisabled?: boolean;
    /** The reply that is still being written below this group. */
    activeContinuation?: {
      parts: readonly TranscriptStreamPart[];
      options: TranscriptStreamOptions;
    };
    activityRunId?: string | null;
    activityGroupKey?: string | null;
    bubbleActivityGroupKey?: string;
    turnDurations?: ReadonlyMap<string, number>;
    latestAssistant?: boolean;
    activeInputRunId?: string;
    pendingSteer?: (message: unknown) => PendingSteer | undefined;
    resolveLiveStream?: TranscriptStreamOptions["resolveLiveStream"];
  };

type RenderItem = SystemEventRenderItem;
type RenderItemOf<Kind extends RenderItem["kind"]> = Extract<RenderItem, { kind: Kind }>;

export type TranscriptFrameOptions = {
  basePath?: string;
  sessionPublicOrigin?: string;
  streamOptions: TranscriptStreamOptions;
  renderGroupOptions: (group: MessageGroup) => TranscriptGroupOptions;
  /** Values a part of the frame shows; render it again only when one of them changed. */
  partDependencies: (
    part: Parameters<typeof chatItemGroups>[0] | TranscriptStreamPart,
  ) => readonly unknown[];
  isWorkExpanded: (key: string) => boolean;
  onToggleWork: (key: string, expanded: boolean) => void;
};

export type TranscriptRealtimeEntries = {
  kind: "realtime";
  assistantName: string;
  userName?: string | null;
  /** Read it in a template or computed: spoken text changes without a new row. */
  readonly entries: readonly RealtimeTalkConversationEntry[];
};

/** What one row of the transcript shows. A row view renders each kind. */
export type TranscriptRowView =
  | { kind: "group"; group: MessageGroup; options: TranscriptGroupOptions }
  | {
      kind: "activity";
      groups: readonly MessageGroup[];
      options: TranscriptGroupOptions;
      presentation: "standalone" | "continuation";
    }
  | {
      kind: "stream";
      parts: readonly TranscriptStreamPart[];
      options: TranscriptStreamOptions;
    }
  | {
      kind: "work";
      item: RenderItemOf<"work-group">;
      options: { expanded: boolean; bubbleMode?: boolean; onToggle: () => void };
    }
  | { kind: "frame"; frame: AgentRunFrameRenderItem; options: TranscriptFrameOptions }
  | {
      kind: "wait";
      sessionKey: string;
      wait: ChatSubagentWait;
      options: TranscriptStreamOptions;
    }
  | { kind: "status"; reason: "background-command" | "message" }
  | { kind: "divider"; item: RenderItemOf<"divider"> }
  | {
      kind: "notice";
      item: RenderItemOf<"notice">;
      modelCatalog?: ModelCatalogEntry[];
      presented?: boolean;
      onOpenHelper?: (sessionKey: string) => void;
      onPermissionRetry?: (message: string) => void;
      recovery?: TranscriptProps;
    }
  | { kind: "system-events"; item: RenderItemOf<"system-event-group"> }
  | TranscriptRealtimeEntries
  | {
      kind: "typing";
      actors: readonly ChatTypingActorView[];
      avatarPlacement?: "gutter" | "footer" | "none";
      overflow?: ChatTypingOverflow;
    };

/** The row above the first message. It can have several parts, from top to bottom. */
export type TranscriptHeaderView = {
  readonly history?: TranscriptHistoryHeader;
  /** Another way to older content, such as pages of saved inputs. Shown without `history`. */
  readonly supplement?: TranscriptHeaderSupplement;
  readonly context?: TranscriptContextHeader;
};

/** "Show earlier messages", or "try again" after an error. */
export type TranscriptHistoryHeader = {
  readonly loading: boolean;
  /** Loading or offline: the action does nothing now. */
  readonly blocked: boolean;
  readonly error: string | null;
  showEarlier(): void;
};

/** Shows or hides the messages that a side chat took over from its parent. */
export type TranscriptContextHeader = {
  readonly expanded: boolean;
  toggle(): void;
};

export type TranscriptHeaderSupplement = {
  readonly content: TemplateRef<unknown>;
  /** Its exact height: the engine places the rows below it before it is measured. */
  readonly height: number;
};
