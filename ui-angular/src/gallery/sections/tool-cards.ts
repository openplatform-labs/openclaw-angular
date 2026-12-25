import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, signal } from "@angular/core";
import type { AgentActivityItem } from "@openclaw/gateway-protocol";
import type { ChatCompaction, MessageGroup, ToolCard } from "@ui/lib/chat/chat-types.ts";
import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import type { InlineCommandPresentation } from "@ui/pages/chat/chat-inline-command-presentation.ts";
import { readInlineToolExpansion } from "@ui/pages/chat/chat-activity-segments.ts";
import type {
  ActivityOperationProps,
  GroupedMessageOptions,
} from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import { prepareGroupedMessage } from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import type { NativeMessageGroupOptions } from "@ui/pages/chat/components/chat-message-group-options.ts";
import type {
  SidebarFullMessageLoader,
  ToolOutputSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  ActivityEntriesTemplate,
  ActivityGroupContent,
  AssistantViews,
  BubbleToolCards,
  ChatActionCard,
  ChatBubbleActivity,
  ChatCompactionActivity,
  ChatImportBoundary,
  ChatStatusNote,
  ChatToolCard,
  ChatToolOutput,
  InlineToolCards,
  SubagentDesktopAvatar,
  SubagentListName,
  SubagentModel,
  ToolMessage,
  WorkGroupSummary,
  type ToolCardOptions,
  type WorkGroupSummaryOptions,
} from "../../app/chat/tools/cards";
import {
  createAssistantMessage,
  createToolCall,
  createToolResultMessage,
  groupsOf,
  toolActivity,
  type TestMessage,
} from "../../app/chat/tools/cards/testing/message-fixtures";
import { ToolCardRowPlaceholder } from "../../app/chat/tools/cards/tool-card-row-placeholder";
import { lazyComponent } from "../../app/shared/content-views/lazy-component";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";

const LOG = Array.from(
  { length: 30 },
  (_, line) => `  ok ${line + 1} transcript keeps row ${line}`,
);
const LONG_PATH = "packages/gateway/src/server/transports/websocket/session-bridge.ts";

const step = (extra: Partial<AgentActivityItem>): AgentActivityItem => ({
  itemId: "step",
  kind: "tool",
  title: "Search",
  phase: "end",
  ...extra,
});

const closed: ToolCard[] = [
  { id: "run", name: "exec", args: { command: "pnpm test transcript --watch=false" }, live: true },
  { id: "ran", name: "exec", args: { command: "git status --short" }, completed: true },
  {
    id: "failed",
    name: "exec",
    args: { command: "pnpm build && pnpm exec playwright test --project=chromium tests/e2e" },
    completed: true,
    isError: true,
    exitCode: 2,
  },
  { id: "read", name: "read", args: { path: LONG_PATH, offset: 40, limit: 20 }, completed: true },
  {
    id: "edit",
    name: "edit",
    args: { path: "src/session.ts", oldText: "a\nb", newText: "a\nc\nd" },
    completed: true,
  },
  {
    id: "writing",
    name: "write",
    args: { path: "src/new-file.ts", content: "" },
    live: true,
    liveDiffStat: { added: 128, removed: 0 },
  },
  {
    id: "search",
    name: "web_search",
    args: { query: "How a very long search query is cut off at the end of a narrow row" },
    activity: step({ status: "blocked" }),
  },
  { id: "unknown", name: "web_search", args: { query: "API docs" }, activity: step({}) },
  { id: "interrupted", name: "grep", args: { pattern: "release" } },
  {
    id: "skipped",
    name: "write",
    args: { path: "notes.md", content: "" },
    completed: true,
    isError: true,
    details: { status: "skipped", deniedReason: "steering" },
  },
  {
    id: "denied",
    name: "exec",
    args: { command: "rm -r build" },
    completed: true,
    isError: true,
    details: {
      approvalReviews: [
        {
          id: "review",
          label: "Guardian",
          status: "denied",
          rationale: "The command deletes files outside the workspace.",
        },
      ],
    },
  },
];

const trail: ToolCard[] = [
  {
    id: "trail-live",
    name: "exec",
    args: { command: "pnpm test" },
    live: true,
    completed: false,
    outputText: LOG.join("\n"),
  },
  {
    id: "trail-done",
    name: "exec",
    args: { command: "ls" },
    completed: true,
    outputText: "README.md\nsrc",
  },
  {
    id: "trail-failed",
    name: "exec",
    args: { command: "make" },
    completed: true,
    isError: true,
    exitCode: 1,
    outputText: "make: *** No targets.  Stop.",
  },
];

const PATCH = {
  changes: [
    {
      path: "src/session.ts",
      kind: { type: "update" },
      diff: [
        "--- a/src/session.ts",
        "+++ b/src/session.ts",
        "@@ -10,6 +10,7 @@",
        " export function open(key: string) {",
        "-  const limit = 20;",
        "+  const limit = 30;",
        "+  const label = `A line that is longer than the panel, so that it wraps: ${key} ${limit}`;",
        "   return connect(key, limit);",
        " }",
        "@@ -90,3 +91,3 @@",
        "-// Old",
        "+// New",
        "",
      ].join("\n"),
    },
  ],
};

const opened: ToolCard[] = [
  {
    id: "open-command",
    name: "exec",
    args: { command: "pnpm test transcript", workdir: "/repo/ui", timeout: 60 },
    completed: true,
    outputText: LOG.join("\n"),
  },
  {
    id: "open-failed",
    name: "exec",
    args: { command: "make release" },
    completed: true,
    isError: true,
    exitCode: 2,
    outputText: "make: *** [release] Error 2",
    outputTruncated: true,
  },
  {
    id: "open-code",
    name: "exec",
    args: { code: "const files = await list();\nreturn files.length;" },
    completed: true,
    outputText: "42",
  },
  { id: "open-patch", name: "apply_patch", args: PATCH, completed: true, outputText: "Done." },
  {
    id: "open-rejected",
    name: "edit",
    args: { path: "src/a.ts", oldText: "before", newText: "after" },
    completed: true,
    isError: true,
    outputText: "The text to replace was not found.",
  },
  {
    id: "open-values",
    name: "web_search",
    args: { query: "OpenClaw release notes", count: 5 },
    completed: true,
    outputText: '{"results":[{"title":"Release notes","url":"https://example.test"}]}',
  },
  { id: "open-error", name: "lookup", completed: true, isError: true },
];

const RUN = "gallery-run";
const steps = [
  ["first", "read", { path: "src/session.ts" }, "completed"],
  ["second", "exec", { command: "pnpm test session" }, "failed"],
  ["third", "web_search", { query: "API docs" }, "running"],
] as const;

function activityGroups(live: boolean, prefix: string): MessageGroup[] {
  const shown = live ? steps : steps.slice(0, 2);
  const activity = shown.map(([id, name, args, status]) =>
    toolActivity({
      toolCallId: `${prefix}-${id}`,
      name,
      args,
      status,
      phase: status === "running" ? "start" : "result",
    }),
  );
  const calls = shown.map(([id, name, args]) => createToolCall(`${prefix}-${id}`, name, args));
  const messages: TestMessage[] = [
    createAssistantMessage(calls, { runId: RUN, activity, timestamp: 1 }),
  ];
  return groupsOf(messages);
}

const spawn = (id: string, label: string, timestamp: number): TestMessage[] => [
  createAssistantMessage([createToolCall(id, "sessions_spawn", { label, task: "Review." })], {
    timestamp,
    runId: RUN,
  }),
  createToolResultMessage(
    id,
    "sessions_spawn",
    JSON.stringify({
      status: "accepted",
      runId: `child-${id}`,
      childSessionKey: `agent:main:subagent:${id}`,
    }),
    { timestamp: timestamp + 1, isError: false, runId: RUN },
  ),
];

type GalleryOptions = GroupedMessageOptions & Pick<ToolCardOptions, "onOpenSidebar">;

@Component({
  selector: "gallery-tool-bubble",
  imports: [AssistantViews, BubbleToolCards, InlineToolCards, NgTemplateOutlet, ToolMessage],
  template: `
    <ng-template #contents>
      @if (state().markdown; as markdown) {
        <div class="chat-text">{{ markdown }}</div>
      }
      <app-assistant-views [state]="state()" [options]="options()" />
      <app-bubble-tool-cards [state]="state()" />
    </ng-template>
    @if (state().onlyToolCards) {
      <app-inline-tool-cards [cards]="state().toolCards" [options]="state().toolRenderOptions" />
    } @else if (state().isStandaloneToolMessage) {
      <app-tool-message [state]="state()" [options]="options()" [renderContents]="contents" />
    } @else {
      <ng-container [ngTemplateOutlet]="contents" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryToolBubble {
  readonly message = input.required<unknown>();
  readonly messageKey = input.required<string>();
  readonly options = input.required<GalleryOptions>();
  protected readonly state = computed(() =>
    prepareGroupedMessage(
      prepareChatMessageRender(this.message()),
      this.messageKey(),
      this.options(),
      this.options().onOpenSidebar,
    ),
  );
}

type Activity = {
  readonly id: string;
  readonly groups: MessageGroup[];
  readonly live?: boolean;
  readonly open?: boolean;
};

const outputContent = (extra: Partial<ToolCard>): ToolOutputSidebarContent => ({
  kind: "tool-output",
  sessionKey: "global",
  card: {
    id: "output",
    callId: "output",
    resultMessageId: "result",
    name: "exec",
    args: { command: "pnpm test" },
    inputText: "pnpm test",
    outputText: LOG.slice(0, 4).join("\n"),
    completed: true,
    ...extra,
  },
});

@Component({
  imports: [
    ActivityEntriesTemplate,
    ActivityGroupContent,
    Button,
    ChatActionCard,
    ChatBubbleActivity,
    ChatCompactionActivity,
    ChatImportBoundary,
    ChatStatusNote,
    ChatToolCard,
    ChatToolOutput,
    GalleryState,
    GalleryToolBubble,
    SubagentDesktopAvatar,
    SubagentListName,
    SubagentModel,
    ToolCardRowPlaceholder,
    WorkGroupSummary,
  ],
  templateUrl: "./tool-cards.html",
  styles: `
    .stack,
    .panels {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
    }

    .panels {
      grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
      gap: var(--space-4);
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
    }

    .narrow {
      width: 220px;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class ToolCardsSection {
  /** The cards that a click opened, or closed when they were open from the start. */
  private readonly toggled = signal<ReadonlySet<string>>(new Set());

  protected readonly closed = closed;
  protected readonly trail = trail;
  protected readonly opened = opened;
  protected readonly inlineCommands: InlineCommandPresentation = { readInlineToolExpansion };
  protected readonly parent: ToolCard = {
    id: "parent",
    name: "exec",
    args: { title: "Inspect the source", code: "await read(); await run();" },
    completed: true,
    outputText: "Both calls finished.",
  };
  protected readonly receipt: ToolCard = {
    id: "receipt",
    name: "progress_card",
    args: {
      plan: [
        { step: "Read the source", status: "completed" },
        { step: "Write the views and check every state of them", status: "in_progress" },
      ],
    },
    completed: true,
  };
  protected readonly fastMode: AgentActivityItem = {
    itemId: "fast-mode-auto:off",
    kind: "status",
    title: "Fast",
    phase: "update",
  };
  protected readonly compaction: ChatCompaction = {
    kind: "compaction",
    key: "compaction",
    phase: "complete",
    label: "Compacted context",
    tokensBefore: 120_000,
    tokensAfter: 30_000,
    durationMs: 2_345,
    timestamp: 1_766_600_000_000,
  };
  protected readonly broken = lazyComponent<unknown>(() =>
    Promise.reject(new Error("The part is broken.")),
  );
  protected readonly activities: readonly Activity[] = [
    { id: "live", groups: activityGroups(true, "live"), live: true },
    { id: "closed", groups: activityGroups(false, "closed") },
    { id: "open", groups: activityGroups(false, "open"), open: true },
  ];
  protected readonly subagents = groupsOf([
    ...spawn("a", "Researcher", 1),
    ...spawn("b", "Reviewer", 3),
    ...spawn("c", "Writer", 5),
  ]);
  protected readonly outputs: readonly {
    readonly id: string;
    readonly content: ToolOutputSidebarContent;
    readonly load?: SidebarFullMessageLoader;
  }[] = [
    { id: "complete", content: outputContent({ resultMessageId: undefined }) },
    { id: "loading", content: outputContent({}), load: () => new Promise(() => undefined) },
    { id: "part", content: outputContent({ outputTruncated: true }), load: async () => null },
    {
      id: "failed",
      content: outputContent({}),
      load: () => Promise.reject(new Error("Not connected")),
    },
  ];
  protected readonly workOptions = computed((): WorkGroupSummaryOptions => ({
    expanded: this.isOpen("work"),
    onToggle: () => this.toggle("work"),
  }));

  protected cardOptions(
    card: ToolCard,
    extra: Partial<ToolCardOptions> & { readonly open?: boolean } = {},
  ): ToolCardOptions {
    const { open = false, ...options } = extra;
    return {
      messageKey: card.id,
      runActive: true,
      interrupted: card.id === "interrupted",
      expanded: this.isOpen(card.id, open),
      onToggleExpanded: () => this.toggle(card.id),
      onOpenWorkspaceFile: () => undefined,
      onOpenSidebar: () => undefined,
      ...options,
    };
  }

  protected activityOptions({
    id,
    live = false,
    open = false,
  }: Omit<Activity, "groups">): NativeMessageGroupOptions {
    return {
      isStreaming: false,
      showReasoning: false,
      sessionKey: id,
      runActive: live,
      activityRunId: live ? RUN : null,
      subagents: { onOpenSession: () => undefined },
      isToolMessageExpanded: (key: string) => this.isOpen(id + key, open),
      onToggleToolMessageExpanded: (key: string) => this.toggle(id + key),
      isToolExpanded: (key: string) => this.isOpen(id + key),
      onToggleToolExpanded: (key: string) => this.toggle(id + key),
    };
  }

  protected bubbleActivity(): NativeMessageGroupOptions {
    return {
      ...this.activityOptions({ id: "bubble", live: true }),
      bubbleMode: true,
      bubbleActivityGroupKey: this.activities[0]?.groups[0]?.key,
    };
  }

  protected bubbleOptions(
    toolCardOverrides: ReadonlyMap<ToolCard, ActivityOperationProps | null>,
  ): GalleryOptions {
    return { isStreaming: false, showReasoning: false, toolCardOverrides };
  }

  private isOpen(id: string, initially = false): boolean {
    return this.toggled().has(id) !== initially;
  }

  private toggle(id: string): void {
    this.toggled.update(
      (ids) => new Set(ids.has(id) ? [...ids].filter((other) => other !== id) : [...ids, id]),
    );
  }
}
