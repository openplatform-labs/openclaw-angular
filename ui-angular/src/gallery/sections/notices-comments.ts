import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  EnvironmentInjector,
  inject,
  signal,
  viewChild,
  viewChildren,
} from "@angular/core";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import type { ChatAttachment, SystemEventGroup } from "@ui/lib/chat/chat-types.ts";
import type { ChatTypingActorView } from "@ui/pages/chat/chat-typing-presence.ts";
import type { ChatAttachmentControlsProps } from "@ui/pages/chat/components/chat-attachment-controls.types.ts";
import type { AttachmentItem } from "@ui/pages/chat/components/chat-message-media.ts";
import type { WelcomeRecentSession } from "@ui/pages/chat/components/chat-welcome.ts";
import type { SentCommentSource } from "../../app/chat/media/attachments/message-attachments";
import {
  ChatCommentController,
  ChatCommentPins,
  ChatSelectionAnnotations,
  ChatSelectionToolbar,
  CommentPreviewChip,
  CommentPreviewRow,
  registerChatCommentViews,
  SentCommentAttachments,
} from "../../app/chat/messages/comments";
import {
  ChatDivider,
  ChatNotice,
  ChatRunFailureNotice,
  ChatSystemEvents,
  ChatTranscriptStatus,
  ChatTypingIndicator,
  ChatWelcome,
  ChatWorkingIndicator,
  MessageReasoning,
  type ChatNoticeRecovery,
  type ChatRunFailureWait,
  type ChatWelcomeOptions,
  type ChatWorkingIndicatorOptions,
  type DividerItem,
  type MessageReasoningOptions,
  type NoticeItem,
} from "../../app/chat/messages/notices";
import { handleChatSelectionPointerUp } from "../../app/chat/transcript/view/selection-popup";
import type { SelectionToolbarRequest } from "../../app/chat/transcript/view/selection-toolbar";
import { GalleryState } from "../gallery-state";

const nothing = (): void => undefined;
const LONG_WORD = "packages/gateway/src/server/transports/websocket/session-bridge.ts";

const notice = (key: string, extra: Partial<NoticeItem>): NoticeItem => ({
  kind: "notice",
  key,
  text: "",
  timestamp: 1,
  ...extra,
});
const divider = (key: string, extra: Partial<DividerItem>): DividerItem => ({
  kind: "divider",
  key,
  label: "",
  timestamp: 1,
  ...extra,
});
const failed = (
  key: string,
  runError: Omit<NonNullable<NoticeItem["runError"]>, "runId">,
  extra: Partial<NoticeItem> = {},
): NoticeItem => notice(key, { runError: { runId: key, ...runError }, ...extra });

const models: ModelCatalogEntry[] = [
  { provider: "anthropic", id: "claude-opus-5-6", name: "Claude Opus 5.6" },
  { provider: "openai", id: "gpt-6.3-astra", name: "GPT-6.3 Astra" },
  { provider: "workstation", id: "first", name: "First", providerName: "Alpha" },
  { provider: "workstation", id: "second", name: "Second", providerName: "Bravo" },
  { provider: "openai", id: "demo", name: "Demo" },
  { provider: "clawrouter", id: "openai/demo", name: "Demo" },
];

const messages = [
  { id: "short", text: "The report is ready. Two of its figures have changed since Monday." },
  {
    id: "long",
    text: "The build takes four minutes on the server and two on a laptop. The tests run in three groups, so that a slow one does not hold up the others.",
  },
];
const comment = (id: string, entryId: string, text: string, words: string): ChatAttachment => {
  const start = messages.find((message) => message.id === entryId)?.text.indexOf(text) ?? 0;
  return {
    id,
    mimeType: "text/plain",
    fileName: "selection-comment.txt",
    selectionAnnotation: {
      text,
      comment: words,
      sessionKey: "main",
      messageId: entryId,
      entryId,
      start,
      end: start + text.length,
    },
  };
};
const sentText = (text: string, words: string) =>
  [
    `Selected text:\n${text}`,
    `User comment:\n${words}`,
    `Source session: main\nSelected text UTF-16 length: ${text.length}\nDOM text UTF-16 range: [0, ${text.length})`,
  ].join("\n\n");
const sentFile = (id: string, text: string, words: string): AttachmentItem => ({
  type: "attachment",
  attachment: {
    url: `data:text/plain;base64,${btoa(sentText(text, words))}`,
    kind: "document",
    label: `${id}-selection-comment.txt`,
    mimeType: "text/plain",
  },
});

type Reasoning = {
  readonly key: string;
  readonly reasoningMarkdown: string;
  readonly bodyMarkdown?: string;
};
const thoughts =
  "The user wants the **figures of Monday**. I compare both files first, and then I write down what differs.\n\n- `report.csv` has one more row\n- the totals are the same";

@Component({
  imports: [
    ChatCommentController,
    ChatCommentPins,
    ChatDivider,
    ChatNotice,
    ChatRunFailureNotice,
    ChatSelectionAnnotations,
    ChatSelectionToolbar,
    ChatSystemEvents,
    ChatTranscriptStatus,
    ChatTypingIndicator,
    ChatWelcome,
    ChatWorkingIndicator,
    CommentPreviewChip,
    CommentPreviewRow,
    GalleryState,
    MessageReasoning,
    SentCommentAttachments,
  ],
  templateUrl: "./notices-comments.html",
  styles: `
    .stack {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
      min-width: 0;
      container: chat-conversation chat-transcript / inline-size;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
      margin-block-end: var(--space-3);
    }

    .toolbar {
      position: relative;
      height: 48px;
    }

    .composer,
    .gallery-bubble {
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }

    .composer {
      width: 100%;
      color: var(--muted);
    }

    .gallery-messages {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
      max-width: 560px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class NoticesCommentsSection {
  protected readonly nothing = nothing;
  protected readonly models = models;
  protected readonly messages = messages;
  protected readonly startedAt = Date.now() - 83_000;

  protected readonly dividers: readonly DividerItem[] = [
    divider("session", { label: "New session" }),
    divider("metric", {
      label: "Compacted context",
      icon: "brain",
      metric: "120k → 30k tokens",
    }),
    divider("fallback", {
      label: "Fallback model is active",
      description: `The first model did not answer in time. The path ${LONG_WORD} was sent again.`,
    }),
  ];
  protected readonly modelChanges: readonly NoticeItem[] = [
    notice("change", {
      label: "Model changed",
      modelChange: { from: "anthropic/claude-opus-5-6", to: "openai/gpt-6.3-astra" },
    }),
    notice("same-name", {
      label: "Model changed",
      modelChange: { from: "workstation/first", to: "workstation/second" },
      description: "The first one is over its limit.",
    }),
    notice("handoff", {
      label: "Context handoff openai/demo → clawrouter/openai/demo",
      modelChange: { from: "openai/demo", to: "clawrouter/openai/demo" },
      handoffDetail: "The last 24 messages were sent.",
      handoffMetric: "256.8k → 23.3k tokens",
    }),
  ];
  protected readonly notices: readonly NoticeItem[] = [
    notice("text", {
      label: "Report",
      text: `The report is ready in \`${LONG_WORD}\`. It has **two** parts.`,
      showTimestamp: true,
      timestamp: 1_766_600_000_000,
    }),
    notice("danger", { label: "Not sent", text: "The other chat is closed.", tone: "danger" }),
    notice("folded", {
      label: "A longer report",
      text: "1. The first part\n2. The second part",
      collapsedBody: true,
    }),
    notice("helper", { label: "A helper looks at it", helperSessionKey: "agent:main:helper" }),
    notice("cancelled", {
      label: "Cancelled",
      text: "Check the report again",
      retiredPendingInput: { id: "input", preview: "Check the report again" },
    }),
  ];
  protected readonly systemEvents: SystemEventGroup = {
    kind: "system-event-group",
    key: "events",
    events: [
      notice("event-1", { label: "Report", text: "The report is ready." }),
      divider("event-2", { label: "New session" }),
      notice("event-3", { label: "Reminder", text: "The build has finished." }),
    ],
  };

  protected readonly reasoning: readonly Reasoning[] = [
    { key: "thinking", reasoningMarkdown: thoughts },
    { key: "closed", reasoningMarkdown: thoughts, bodyMarkdown: "The answer" },
    { key: "open", reasoningMarkdown: thoughts, bodyMarkdown: "The answer" },
  ];
  private readonly expanded = signal<ReadonlySet<string>>(new Set(["reasoning:open"]));

  protected readonly working: readonly ChatWorkingIndicatorOptions[] = [
    { workingIndicator: "claw" },
    { workingIndicator: "dots", workingPhrases: ["Building"] },
    { workingIndicator: "brand", outputTokens: 1_240 },
    { workingIndicator: "none", runningSubagents: 1 },
    { waitingApproval: true },
    { waitingSubagents: { startedAt: 1, runningCount: 2, sessions: [] } },
    { startupLabel: "Starting the environment" },
    { retryAt: Date.now() + 25_000 },
    { outputTokens: 27, runningSubagents: 3, onOpenSubagents: nothing },
    { presentation: "continuation", outputTokens: 27 },
    { bubbleMode: true, outputTokens: 12 },
  ];

  protected readonly typing: readonly ChatTypingActorView[] = [
    { id: "ana", label: "Ana", preview: "Could you also look at the second", cursor: 14 },
    { id: "ben", label: "Ben" },
    { id: "cleo", label: "Cleo", preview: "One more", paused: true },
    { id: "dan", label: "Dan with a very long name that does not fit" },
    { id: "eve", label: "Eve" },
    { id: "finn", label: "Finn" },
    { id: "gus", label: "Gus" },
  ];

  protected readonly failures: readonly NoticeItem[] = [
    failed("inline", { summary: "The model stopped." }),
    failed("repeated", { summary: "The model stopped again." }, { repeatCount: 3 }),
    failed("presented", {
      summary: "The conversation changed.",
      presentation: {
        title: "Your message didn't run because the conversation changed.",
        description: "Refresh the conversation, then send it again.",
        recoveries: ["refresh"],
        details: "The recorded outcome is unknown.",
      },
    }),
    failed("limit", {
      summary: "Too many requests",
      cause: { provider: "anthropic", model: "claude-opus-5-6", failoverReason: "rate_limit" },
    }),
    notice("stopped", {
      fallbackRunError: {
        kind: "stop",
        summary: `The run stopped.\n\nError: the connection was closed at ${LONG_WORD}:42`,
      },
    }),
    notice("busy", {
      fallbackRunError: { kind: "state_contention", summary: "The server was busy." },
    }),
  ];
  protected readonly wait: ChatRunFailureWait = {
    resetAt: Date.now() + 3_600_000,
    time: "4:30 PM",
    dated: false,
    title: "Today at 4:30 PM",
    cancel: nothing,
  };

  protected readonly welcome: ChatWelcomeOptions = {
    currentAgentId: "briefing",
    assistantName: "Briefing",
    assistantAvatar: null,
    description: "Follows your repositories and says what has changed.",
    recommendedPrompts: [
      "Set up a repository",
      "Show my tracked projects",
      "Compare the figures of this week with those of the week before and tell me what stands out",
    ],
    onDraftChange: nothing,
    onSend: nothing,
    onOpenSession: nothing,
  };
  protected readonly withoutModel: ChatWelcomeOptions = {
    assistantName: "Assistant",
    assistantAvatar: null,
    modelSetupRequired: true,
    onModelSetup: nothing,
    onDraftChange: nothing,
    onSend: nothing,
  };
  protected readonly recents: readonly WelcomeRecentSession[] = [
    { key: "a", name: "Figures of the week", subtitle: "main", updatedAt: Date.now() - 300_000 },
    {
      key: "b",
      name: "A session with a very long name that does not fit into one line of a phone",
      subtitle: undefined,
      updatedAt: Date.now() - 86_400_000,
    },
  ];

  protected readonly draft = signal<readonly ChatAttachment[]>([
    comment(
      "one",
      "short",
      "Two of its figures",
      "Which ones? Please name them, with the old value.",
    ),
    comment("two", "long", "on a laptop", ""),
  ]);
  protected readonly controls = computed((): ChatAttachmentControlsProps => ({
    attachments: [...this.draft()],
    getAttachments: () => [...this.draft()],
    onAttachmentsChange: (next) => this.draft.set(next),
  }));
  protected readonly sentFiles = [
    sentFile("first", "Two of its figures", "Which ones?"),
    sentFile("second", "The tests run in three groups", "Four would be better."),
  ];
  protected readonly resolveSent = ({ attachment }: AttachmentItem): SentCommentSource => ({
    identity: attachment.url,
    src: attachment.url,
    pending: false,
  });

  protected readonly toolbar: SelectionToolbarRequest = {
    ariaLabel: "Selection actions",
    container: document.body,
    actions: [
      { id: "add-to-chat", label: "Add to chat", run: nothing },
      {
        id: "ask-side-chat",
        label: "Ask in side chat",
        ariaLabel: "Ask in side chat",
        run: nothing,
      },
      {
        id: "ask-new-session",
        label: "New session",
        ariaLabel: "Ask in a new session",
        run: nothing,
      },
    ],
  };

  private readonly pins = viewChild.required<ChatCommentPins>("pins");
  private readonly bubbles = viewChildren<ElementRef<HTMLElement>>("bubble");
  protected readonly elements = computed(
    () =>
      new Map(
        this.bubbles().map(({ nativeElement }, index) => [
          messages[index]?.id ?? "",
          nativeElement,
        ]),
      ),
  );
  protected readonly visiblePin = (id: string) => this.pins().visiblePin(id);
  protected readonly sourceBubbles = () => this.elements().values();

  constructor() {
    inject(DestroyRef).onDestroy(registerChatCommentViews(inject(EnvironmentInjector)));
  }

  protected reasoningOptions(state: Reasoning): MessageReasoningOptions {
    const expanded = this.expanded();
    return {
      isStreaming: state.bodyMarkdown === undefined,
      isUserMessageExpanded: (id) => expanded.has(id),
      onToggleUserMessageExpanded: (id) =>
        this.expanded.update((ids) =>
          ids.has(id) ? new Set([...ids].filter((other) => other !== id)) : new Set([...ids, id]),
        ),
    };
  }

  protected recoveryOf(item: NoticeItem): ChatNoticeRecovery {
    return {
      sessionKey: "main",
      failureActionsRunId: item.key,
      connected: true,
      onRetryRun: nothing,
      onRefreshRunFailure: nothing,
      onChooseRunFailureModel: nothing,
      onRefresh: async () => undefined,
    };
  }

  protected select(event: PointerEvent): void {
    handleChatSelectionPointerUp(event, {
      paneId: "gallery",
      onAskSideChat: nothing,
      onAskNewSession: nothing,
    });
  }
}
