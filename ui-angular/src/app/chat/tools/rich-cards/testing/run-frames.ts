import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import type { AgentRunFrameRenderItem } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import type {
  TranscriptFrameOptions,
  TranscriptStreamOptions,
} from "../../../transcript/engine/transcript-props";

export function messageGroup(
  key: string,
  message: Record<string, unknown> = {},
  overrides: Partial<MessageGroup> = {},
): MessageGroup {
  const { role = "assistant", timestamp = 1_000, ...fields } = message;
  return {
    kind: "group",
    key: `group:${key}`,
    role: String(role),
    visibleContent: "text",
    messages: [
      {
        key,
        message: { role, content: `Text of ${key}`, timestamp, ...fields },
        hasVisibleContent: true,
      },
    ],
    timestamp: Number(timestamp),
    isStreaming: false,
    runId: "run-1",
    ...overrides,
  };
}

/** A message that starts after something woke the run up again. */
export const continuationOf = (source: string) => ({ __openclaw: { continuation: { source } } });

export function runFrame(
  parts: AgentRunFrameRenderItem["parts"],
  overrides: Partial<AgentRunFrameRenderItem> = {},
): AgentRunFrameRenderItem {
  return {
    kind: "agent-run-frame",
    key: "frame-1",
    runId: "run-1",
    boundaryId: "send:run-1",
    outcome: { kind: "completed", actionOwner: null },
    parts,
    ...overrides,
  };
}

export function frameOptions(
  overrides: Partial<TranscriptFrameOptions> = {},
): TranscriptFrameOptions {
  return {
    streamOptions: {} as TranscriptStreamOptions,
    renderGroupOptions: () => ({ showReasoning: false }),
    partDependencies: (part) => [part],
    isWorkExpanded: () => false,
    onToggleWork: () => undefined,
    ...overrides,
  };
}
