import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import {
  prepareMessageGroup,
  type TestMessage,
} from "../../../tools/cards/testing/message-fixtures";

export {
  createAssistantMessage,
  createMessageEntry,
  createToolCall,
  createToolResultMessage,
  prepareMessageGroup,
  type TestMessage,
} from "../../../tools/cards/testing/message-fixtures";

type Entry = Omit<MessageGroup["messages"][number], "hasVisibleContent">;

/** Like createMessageGroup() of ui/src/pages/chat/components/chat-message.test-support.ts. */
export function createMessageGroup(
  message: unknown,
  role: string,
  overrides: Omit<Partial<MessageGroup>, "messages"> & { messages?: readonly Entry[] } = {},
): MessageGroup {
  const { messages: entries, ...rest } = overrides;
  const own = (message as TestMessage | undefined)?.["timestamp"];
  const timestamp = rest.timestamp ?? (typeof own === "number" ? own : Date.now());
  const groups = (entries ?? [{ key: `${role}:${timestamp}:message`, message }]).map((entry) =>
    prepareMessageGroup(entry),
  );
  const visible = groups.map((group) => group.visibleContent);
  return {
    kind: "group",
    key: `${role}:${timestamp}`,
    role,
    messages: groups.flatMap((group) => group.messages),
    visibleContent: visible.includes("non-text")
      ? "non-text"
      : visible.includes("text")
        ? "text"
        : "none",
    timestamp,
    isStreaming: false,
    ...rest,
  };
}

export const createUserMessage = (content: unknown, extra: TestMessage = {}): TestMessage => ({
  role: "user",
  content,
  timestamp: 1_000,
  ...extra,
});

/** A picture of one pixel. */
export const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
