import type { AgentActivityItem } from "@openclaw/gateway-protocol";
import { projectAgentActivityItem } from "@openclaw-src/agents/agent-activity-presentation.js";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { resolveToolDisplay } from "@ui/lib/chat/tool-display.ts";
import { groupMessages } from "@ui/pages/chat/chat-thread-grouping.ts";
import { buildCachedChatItems } from "@ui/pages/chat/chat-thread.ts";

export type TestMessage = Record<string, unknown>;
type TestEntry = Omit<MessageGroup["messages"][number], "hasVisibleContent">;

export function prepareMessageGroup(entry: TestEntry): MessageGroup {
  const [group] = groupMessages([{ kind: "message", ...entry }]);
  if (group?.kind !== "group" || !group.messages[0]) {
    throw new Error("expected a prepared message entry");
  }
  return group;
}

export function createMessageEntry(
  key: string,
  message: unknown,
): MessageGroup["messages"][number] {
  const [entry] = prepareMessageGroup({ key, message }).messages;
  if (!entry) {
    throw new Error("expected a message entry");
  }
  return entry;
}

export function createToolGroup(
  key: string,
  messages: readonly TestEntry[],
  overrides: Partial<Omit<MessageGroup, "messages">> = {},
): MessageGroup {
  const groups = messages.map(prepareMessageGroup);
  const visible = groups.map((group) => group.visibleContent);
  const message = messages[0]?.message as TestMessage | undefined;
  return {
    kind: "group",
    key,
    role: "tool",
    messages: groups.flatMap((group) => group.messages),
    visibleContent: visible.includes("non-text")
      ? "non-text"
      : visible.includes("text")
        ? "text"
        : "none",
    timestamp: typeof message?.["timestamp"] === "number" ? message["timestamp"] : 1,
    isStreaming: false,
    ...overrides,
  };
}

export const createToolCall = (
  id: string,
  name: string,
  args: unknown,
  extra: TestMessage = {},
) => ({
  type: "toolcall",
  id,
  name,
  arguments: args,
  ...extra,
});

export const createToolResultBlock = (
  id: string,
  name: string,
  text: string,
  extra: TestMessage = {},
) => ({ type: "tool_result", id, name, text, ...extra });

export const createAssistantMessage = (content: unknown, extra: TestMessage = {}): TestMessage => ({
  role: "assistant",
  content,
  timestamp: 1,
  ...extra,
});

export const createToolResultMessage = (
  toolCallId: string,
  toolName: string,
  content: unknown,
  extra: TestMessage = {},
): TestMessage => ({
  role: "toolResult",
  toolCallId,
  toolName,
  content,
  timestamp: 1,
  ...extra,
});

/** What the gateway records for a call. projectAgentToolActivity itself needs Node packages. */
export function toolActivity(call: {
  readonly toolCallId: string;
  readonly name: string;
  readonly args: Record<string, unknown>;
  readonly phase?: "start" | "result";
  readonly status?: AgentActivityItem["status"] | "unknown";
  readonly isError?: boolean;
}): AgentActivityItem {
  const { toolCallId, name, args, phase = "start", isError } = call;
  const display = resolveToolDisplay({ name, args });
  const status =
    phase === "start"
      ? "running"
      : call.status === "unknown"
        ? undefined
        : (call.status ?? (isError === undefined ? undefined : isError ? "failed" : "completed"));
  return projectAgentActivityItem(
    {
      itemId: `tool:${toolCallId}`,
      toolCallId,
      name,
      kind: "tool",
      phase: phase === "result" ? "end" : phase,
      title: display.label,
      ...(status ? { status } : { summary: "Outcome unknown" }),
      ...(display.detail ? { meta: display.detail } : {}),
      commandBearing: name.endsWith("exec") && typeof args["command"] === "string",
    },
    { args },
  );
}

const isRecord = (value: unknown): value is TestMessage =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Records the calls of each message that has a call, as the gateway does for the history. */
export function withRecordedActivity(messages: readonly TestMessage[]): TestMessage[] {
  const blocks = messages.flatMap((message) =>
    message["role"] === "toolResult"
      ? [{ ...message, type: "tool_result", id: message["toolCallId"] }]
      : Array.isArray(message["content"])
        ? message["content"].filter(isRecord)
        : [],
  );
  return messages.map((message) => {
    const content = message["content"];
    const calls = Array.isArray(content)
      ? content.filter(isRecord).filter((block) => block["type"] === "toolcall")
      : [];
    if (calls.length === 0 || message["activity"]) {
      return message;
    }
    const activity = calls.map(({ id, name, arguments: args }) => {
      const result = blocks.find((block) => block["type"] === "tool_result" && block["id"] === id);
      const item = toolActivity({
        toolCallId: String(id),
        name: String(name),
        args: isRecord(args) ? args : {},
        phase: "result",
        ...(typeof result?.["isError"] === "boolean" ? { isError: result["isError"] } : {}),
      });
      return result ? item : { ...item, summary: undefined, unpairedCall: true };
    });
    return { ...message, activity };
  });
}

export function groupsOf(
  messages: readonly TestMessage[],
  overrides: Partial<Parameters<typeof buildCachedChatItems>[0]> = {},
): MessageGroup[] {
  return buildCachedChatItems({
    paneId: "test",
    sessionKey: "main",
    runId: null,
    messages: [...messages],
    toolMessages: [],
    streamSegments: [],
    stream: null,
    streamStartedAt: null,
    showToolCalls: true,
    ...overrides,
  }).filter((item): item is MessageGroup => item.kind === "group");
}
