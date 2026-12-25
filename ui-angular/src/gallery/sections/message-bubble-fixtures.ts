import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type { PendingSteer } from "@ui/pages/chat/chat-pending-input-display.ts";
import { createReplyPreviewResolver } from "@ui/pages/chat/components/chat-reply-preview.ts";
import {
  createAssistantMessage,
  createMessageGroup,
  createToolCall,
  createToolResultMessage,
  createUserMessage,
  type TestMessage,
} from "../../app/chat/messages/bubble/testing/message-fixtures";
import {
  createToolGroup,
  withRecordedActivity,
} from "../../app/chat/tools/cards/testing/message-fixtures";
import type { ChatMessageGroupOptions } from "../../app/chat/tools/rich-cards/message-views";
import {
  frameOptions as runFrameOptions,
  runFrame,
} from "../../app/chat/tools/rich-cards/testing/run-frames";
import type { TranscriptStreamPart } from "../../app/chat/transcript/engine/transcript-props";

export const nothing = () => undefined;
const START = Date.UTC(2026, 4, 12, 9, 30);
const at = (minutes: number) => START + minutes * 60_000;

const alice = { id: "alice", name: "Alice Chen" };
const jordan = { id: "jordan", name: "Jordan Lee" };

export const options: ChatMessageGroupOptions = {
  showReasoning: false,
  showToolCalls: true,
  sessionKey: "agent:main:main",
  agentId: "main",
  mainKey: "main",
  assistantName: "OpenClaw",
  userId: "self",
  userName: "Alex",
  contextWindow: 200_000,
  agents: [{ id: "main" }, { id: "research", identity: { name: "Research Agent", emoji: "🔬" } }],
  isUserMessageExpanded: () => false,
  onReply: nothing,
  onRewind: nothing,
};

const user = (id: string, content: unknown, minutes = 0, extra: TestMessage = {}): TestMessage =>
  createUserMessage(content, { timestamp: at(minutes), __openclaw: { id }, ...extra });
const agent = (id: string, content: unknown, minutes = 1, extra: TestMessage = {}): TestMessage =>
  createAssistantMessage(content, { timestamp: at(minutes), __openclaw: { id }, ...extra });
const groupOf = (
  role: string,
  messages: readonly TestMessage[],
  extra: Partial<MessageGroup> = {},
): MessageGroup =>
  createMessageGroup(messages[0], role, {
    ...extra,
    messages: messages.map((message, index) => ({
      key: `${role}:${String(message["timestamp"])}:${index}`,
      message,
    })),
  });

const usage = {
  input: 12_400,
  output: 860,
  cacheRead: 9_000,
  cacheWrite: 1_200,
  cost: { total: 0.0421 },
  contextUsage: { state: "available", promptTokens: 21_000, totalTokens: 21_860 },
};

export const question = groupOf("user", [
  user("question", "Which tests of the transcript are slow, and what can we do about them?"),
]);
export const answer = groupOf("assistant", [
  agent(
    "answer",
    "Three of them. They build the whole history again for each row:\n\n" +
      "- `transcript.spec.ts` renders 4,000 rows.\n" +
      "- `reply.spec.ts` waits for a timer.\n\n" +
      "I would keep one history for the file and move the timers to a fake clock.",
    1,
    { usage, model: "claude-opus", provider: "anthropic" },
  ),
]);

export const severalQuestions = groupOf("user", [
  user("prompt-1", "Can you check the release?"),
  user("prompt-2", "The build of last night failed.", 1),
  user("prompt-3", "Ping me when it is green.", 2),
]);
export const severalAnswers = groupOf("assistant", [
  agent("answer-1", "The build failed in the signing step.", 3),
  agent("answer-2", "The certificate had expired. I asked for a new one.", 4),
  agent("answer-3", "It is green now.", 5),
]);
export const withReactions = (...ids: string[]): Partial<ChatMessageGroupOptions> => ({
  onReact: nothing,
  messageReactions: new Map(
    ids.map((id, index) => [
      id,
      [
        {
          emoji: "👍",
          count: 2,
          identities: [
            { id: "self", label: "Alex" },
            { id: "p", label: "Riley" },
          ],
        },
        ...(index > 0
          ? [{ emoji: "🎉", count: 1, identities: [{ id: "p", label: "Riley" }] }]
          : []),
      ],
    ]),
  ),
});

const peerMessage = user(
  "peer",
  "I moved the checklist to the wiki. Please add your part until Friday.",
  0,
  { __openclaw: { id: "peer", senderId: alice.id, senderName: alice.name } },
);
export const peer = groupOf("user", [peerMessage], { sender: alice, senderLabel: alice.name });
export const peerReply = groupOf(
  "user",
  [user("peer-reply", "Mine is done.", 2, { __openclaw: { id: "peer-reply", replyToId: "peer" } })],
  { sender: jordan, senderLabel: jordan.name, replyShared: true },
);
export const ownReply = groupOf(
  "user",
  [
    user("own-reply", "I need until Monday.", 3, {
      __openclaw: { id: "own-reply", replyToId: "peer" },
    }),
  ],
  { replyShared: true },
);
export const sharedAnswer = groupOf("assistant", [agent("shared", "I noted Monday for Alex.", 4)], {
  replyToSender: alice,
  replyToMessage: {
    key: "peer",
    message: peerMessage,
  },
  replyShared: true,
});
export const externalReply = groupOf(
  "user",
  [
    user("external", "Works for me.", 5, {
      __openclaw: {
        id: "external",
        externalReply: { channelLabel: "Nextcloud", messageId: "41" },
      },
    }),
  ],
  { sender: jordan, senderLabel: jordan.name, replyShared: true },
);
export const replies: Partial<ChatMessageGroupOptions> = {
  onOpenReply: nothing,
  resolveReplyPreview: createReplyPreviewResolver(
    new Map([
      [
        "peer",
        {
          messageId: "peer",
          senderLabel: alice.name,
          message: peerMessage,
        },
      ],
    ]),
    {
      assistantName: "OpenClaw",
      replyMessageAccess: {
        read: () => undefined,
        status: (id: string) => (id === "pending" || id === "missing" ? id : undefined),
      },
    },
  ),
};
export const replyTo = (id: string, name?: string) =>
  groupOf(
    "assistant",
    [
      agent(`reply-to-${id}-${name ?? ""}`, "Done.", 6, {
        __openclaw: {
          id: `reply-to-${id}`,
          replyToId: id,
          ...(name ? { replyToPreview: { senderLabel: name, text: "" } } : {}),
        },
      }),
    ],
    { replyShared: true },
  );

export const forwardedAgent = groupOf("assistant", [agent("from-agent", "I found four papers.")], {
  senderSession: { sessionKey: "agent:research:main", agentId: "research" },
});
export const forwardedAutomation = groupOf(
  "assistant",
  [agent("from-cron", "Nothing new today.")],
  {
    senderSession: {
      sessionKey: "agent:main:cron:digest:run:42",
      agentId: "main",
      label: "Morning digest",
    },
  },
);
export const forwardedUnknown = groupOf("assistant", [agent("from-old", "An older report.")], {
  senderSession: { agentId: "main" },
});

export const sending = (state: string) =>
  groupOf("user", [
    user(`send-${state}`, `Deploy the branch to staging, please.`, 7, {
      __openclaw: {
        id: `send-${state}`,
        kind: "pending-send",
        state,
        error: state === "failed" ? "The gateway did not answer." : undefined,
      },
    }),
  ]);
export const sendActions = (state: string): Partial<ChatMessageGroupOptions> => ({
  connected: state !== "waiting-reconnect",
  onRetryQueuedMessage: nothing,
  onDiscardQueuedMessage: nothing,
});
export const steering = groupOf("user", [user("steer", "Use the shorter approach.", 8)]);
export const steer = (available: boolean): Partial<ChatMessageGroupOptions> => ({
  onSteerNow: nothing,
  pendingSteer: () =>
    ({
      id: "steer",
      runId: "send",
      acceptedAt: 1,
      state: "queued",
      message: {},
      sendNow: available || undefined,
      steerNow: { status: available ? "available" : "blocked", tools: available ? [] : ["upload"] },
    }) as PendingSteer,
});

export const long = groupOf("user", [
  user(
    "long",
    `Please go through these notes.\n\n${"The nightly build writes its log to the shared folder, and nobody reads it. ".repeat(24)}\n\nThis is the end.`,
  ),
]);

export const reasoning = groupOf("assistant", [
  agent("reasoning", [
    { type: "thinking", thinking: "The log names the step. I compare it with the last good run." },
    { type: "text", text: "The signing step fails since Monday." },
  ]),
]);
export const rich = groupOf("assistant", [
  agent(
    "rich",
    "## Result\n\n| Step | Before | After |\n| --- | ---: | ---: |\n| Build | 12 min | 7 min |\n| Tests | 31 min | 14 min |\n\n" +
      "```ts\nconst history = createHistory({ rows: 4_000 });\nexport const show = (row: number) => history.at(row);\n```\n\n> One history for the whole file.\n\n1. Merge the branch.\n2. Watch the next build.",
  ),
]);
export const interrupted = groupOf("assistant", [
  agent("interrupted", "From the earliest river towns to", 1, {
    openclawAbort: { aborted: true, origin: "rpc", runId: "stopped" },
    stopReason: "stop",
  }),
]);
export const cut = groupOf("assistant", [
  agent("cut", "The first part of a long answer", 1, {
    __openclaw: { id: "cut", truncated: true },
  }),
]);
export const failedExpansion: Partial<ChatMessageGroupOptions> = {
  loadFullAssistantMessage: async () => null,
  onToggleAssistantMessageExpanded: nothing,
  getAssistantMessageExpansion: () => ({ status: "error", revision: 9 }),
};

const picture = (width: number, height: number, color: string) =>
  `data:image/svg+xml;base64,${btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><circle cx="50%" cy="50%" r="25%" fill="#fff"/></svg>`,
  )}`;
export const sentPictures = groupOf("user", [
  user("pictures", [
    { type: "text", text: "These two look different on my screen." },
    {
      type: "image",
      url: picture(320, 200, "#0f62fe"),
      alt: "First picture",
      width: 320,
      height: 200,
    },
    {
      type: "image",
      url: picture(200, 200, "#8a3ffc"),
      alt: "Second picture",
      width: 200,
      height: 200,
    },
  ]),
]);
export const answeredPicture = groupOf("assistant", [
  agent("answered-picture", [
    { type: "text", text: "The left one has the old colours." },
    {
      type: "image",
      url: picture(480, 240, "#24a148"),
      alt: "Comparison",
      width: 480,
      height: 240,
    },
    {
      type: "attachment",
      attachment: {
        kind: "document",
        label: "comparison.pdf",
        url: "https://example.test/comparison.pdf",
        mimeType: "application/pdf",
        sizeBytes: 48_200,
      },
    },
  ]),
]);

const snapshot = {
  page: "review:board",
  detail: { filter: "stuck" },
  title: "Parser work",
  file: "src/parser.ts",
};
export const workContext = groupOf("user", [
  user("work-context", "Why is this one stuck?", 0, {
    __openclaw: {
      id: "work-context",
      workContext: { snapshot, text: "Why is this one stuck?" },
    },
  }),
]);
export const appContext = groupOf("user", [
  user("app-context", "Describe this shell.", 0, {
    __openclaw: {
      id: "app-context",
      appContext: [{ title: "Helmet shell", description: "Shared facts about the shell" }],
    },
  }),
]);
export const conflict = groupOf("custom", [
  {
    role: "custom",
    customType: "cloud-workspace-conflict",
    content: "",
    details: {
      paths: ["one", "two", "three", "four", "five", "six"].map((name) => `src/${name}.ts`),
      stagedResultRef: "refs/openclaw/worker-results/claim-456",
      totalCount: 7,
    },
    timestamp: at(9),
  },
]);

export const reading: TranscriptStreamPart = {
  kind: "reading-indicator",
  key: "reading",
  startedAt: Date.now() - 14_000,
};
export const writing: TranscriptStreamPart = {
  kind: "stream",
  key: "writing",
  text: "The signing step fails since Monday, because the certificate",
  startedAt: Date.now() - 14_000,
  isStreaming: true,
};

const calls = withRecordedActivity([
  agent("calls", [
    createToolCall("read", "read", { path: "src/session.ts" }),
    createToolCall("run", "exec", { command: "pnpm test transcript" }),
  ]),
  createToolResultMessage("read", "read", "export const session = 1;", {
    timestamp: at(2),
    isError: false,
  }),
  createToolResultMessage("run", "exec", "12 passed", { timestamp: at(3), isError: false }),
]);
export const tools = createToolGroup(
  "tools",
  calls.map((message, index) => ({ key: `tools-${index}`, message })),
  { timestamp: at(1), runId: "run-1" },
);
const comment = groupOf("assistant", [
  agent("comment", "I look at the last runs first.", 1, { phase: "commentary" }),
]);
const result = groupOf("assistant", [
  agent("result", "All twelve tests pass again.", 4, { usage }),
]);

export const finishedRun = runFrame([comment, tools, result], {
  key: "finished",
  outcome: { kind: "completed", actionOwner: result.messages[0] ?? null },
});
export const activeRun = runFrame(
  [comment, tools, { kind: "stream-run", key: "writing-run", parts: [writing] }],
  { key: "active", outcome: { kind: "active" } },
);
export const frameOptions = runFrameOptions({
  renderGroupOptions: () => options,
  isWorkExpanded: () => true,
});
