import { messageSubagentCompletions } from "@openclaw-src/shared/subagent-completion.js";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { type ChatSourcePreview, extractChatSourcePreviews } from "@ui/lib/chat/source-previews.ts";
import {
  type AgentRunFrameRenderItem,
  chatItemGroups,
} from "@ui/pages/chat/chat-agent-run-grouping.ts";
import { readHandoffDisplay } from "@ui/pages/chat/chat-sessions-yield.ts";
import { rawMessageTimestamp } from "@ui/pages/chat/chat-thread-items.ts";
import {
  type ProjectedContinuationSource,
  readProjectedContinuation,
} from "@ui/pages/chat/chat-turn-boundary.ts";
import {
  NO_REPLY_LINE,
  type ReplyLine,
  resolveGroupReplyLine,
} from "@ui/pages/chat/components/chat-reply-attribution.ts";
import type {
  TranscriptFrameOptions,
  TranscriptStreamPart,
} from "../../../transcript/engine/transcript-props";
import type { ChatCompletionDelay } from "../message-views";

export type RunFramePart =
  | Exclude<AgentRunFrameRenderItem["parts"][number], { kind: "stream-run" }>
  | TranscriptStreamPart;

/** What woke the run again before a part, and after how long. */
export type RunFrameResume = {
  readonly elapsed: number;
  readonly source: ProjectedContinuationSource;
  /** The part itself is the receipt of the subagent and shows the delay. */
  readonly receipt?: ChatCompletionDelay;
};

export type PreparedRunFrame = {
  /** Stands for the whole run: its header, footer and avatar. */
  readonly shell: MessageGroup;
  readonly actionOwner: MessageGroup["messages"][number] | null;
  readonly replyLine: ReplyLine;
  readonly parts: readonly RunFramePart[];
  readonly firstBubbleKey: string | null;
  readonly sources: readonly ChatSourcePreview[];
  readonly replyGroups: readonly MessageGroup[];
  readonly resumes: ReadonlyMap<string, RunFrameResume>;
};

export function runFramePartKey(part: RunFramePart): string {
  return `${part.kind}:${part.key}`;
}

function flattenParts(frame: AgentRunFrameRenderItem): RunFramePart[] {
  return frame.parts.flatMap<RunFramePart>((part) =>
    part.kind === "stream-run" ? part.parts : [part],
  );
}

/** The keys of the texts a part shows, in reading order. */
function bubbleKeys(part: RunFramePart): string[] {
  if (part.kind === "stream") {
    return part.text.trim() ? [part.key] : [];
  }
  return part.kind === "group" && part.role !== "tool"
    ? part.messages.filter((message) => message.hasVisibleContent).map((message) => message.key)
    : [];
}

function findResumes(parts: readonly RunFramePart[]): Map<string, RunFrameResume> {
  const resumes = new Map<string, RunFrameResume>();
  let stopped: unknown;
  for (const part of parts) {
    const groups = chatItemGroups(part);
    const firstItem = groups[0]?.messages[0];
    const first = firstItem?.message;
    const source = readProjectedContinuation(first);
    const resumedAt = rawMessageTimestamp(first);
    const yieldedAt = rawMessageTimestamp(stopped);
    if (
      firstItem &&
      source &&
      resumedAt &&
      yieldedAt &&
      yieldedAt < resumedAt &&
      !readHandoffDisplay(stopped)
    ) {
      const elapsed = resumedAt - yieldedAt;
      const receipt =
        source === "subagent" && messageSubagentCompletions(first).length > 0
          ? { key: firstItem.key, elapsed }
          : undefined;
      resumes.set(runFramePartKey(part), { elapsed, source, receipt });
    }
    stopped = groups.at(-1)?.messages.at(-1)?.message ?? stopped;
  }
  return resumes;
}

/** Port of `prepareFrame` in ui/src/pages/chat/components/chat-agent-run-frame.tsx. */
export function prepareRunFrame(
  frame: AgentRunFrameRenderItem,
  options: TranscriptFrameOptions,
): PreparedRunFrame {
  const { fragment } = frame;
  const source = fragment?.source ?? frame;
  const groups = chatItemGroups(fragment?.first || fragment?.last ? source : frame);
  const firstAssistant =
    fragment?.firstAssistant ?? groups.find((group) => group.role === "assistant");
  const sourceActionOwner = source.outcome.kind === "completed" ? source.outcome.actionOwner : null;
  const actionOwner = !fragment || fragment.last ? sourceActionOwner : null;
  const representative = fragment?.representative ?? firstAssistant ?? groups[0];
  const streamRun = frame.parts.find((part) => part.kind === "stream-run");
  const parts = flattenParts(frame);
  const streamStarts = frame.parts.flatMap((part) =>
    part.kind === "stream-run" ? part.parts.map((streamPart) => streamPart.startedAt) : [],
  );
  const shell: MessageGroup = {
    key: frame.key,
    kind: "group",
    role: "assistant",
    senderLabel: firstAssistant?.senderLabel,
    replyToSender: firstAssistant?.replyToSender ?? streamRun?.replyToSender,
    replyToMessage: firstAssistant?.replyToMessage ?? streamRun?.replyToMessage,
    replyPreviousMessageId:
      firstAssistant?.replyPreviousMessageId ?? streamRun?.replyPreviousMessageId,
    replyShared: firstAssistant?.replyShared,
    replyTurnSource: firstAssistant?.replyTurnSource,
    replyCurrentSource: firstAssistant?.replyCurrentSource,
    messages:
      fragment && !fragment.first && !fragment.last
        ? (groups[0]?.messages ?? [])
        : (representative?.messages ?? []),
    visibleContent: representative?.visibleContent ?? "none",
    timestamp:
      (actionOwner ? rawMessageTimestamp(actionOwner.message) : null) ??
      Math.min(...groups.map((group) => group.timestamp), ...streamStarts, Date.now()),
    isStreaming: frame.outcome.kind === "active",
    runId: frame.runId,
  };
  const repliedGroup =
    sourceActionOwner && groups.find((group) => group.messages.includes(sourceActionOwner));
  const replyGroups = source.detachedGroups ? [...source.detachedGroups, ...groups] : groups;
  return {
    shell,
    actionOwner,
    replyLine:
      fragment && !fragment.first
        ? NO_REPLY_LINE
        : resolveGroupReplyLine(
            {
              ...(repliedGroup || shell),
              replyPreviousMessageId: shell.replyPreviousMessageId,
            },
            options.renderGroupOptions(shell).resolveReplyPreview,
            groups.flatMap((group) => group.messages),
          ),
    parts,
    firstBubbleKey: fragment ? fragment.firstBubbleKey : (parts.flatMap(bubbleKeys)[0] ?? null),
    sources: actionOwner
      ? extractChatSourcePreviews({
          groups: replyGroups,
          answer: actionOwner.message,
          runId: frame.runId,
          basePath: options.basePath,
          sessionPublicOrigin: options.sessionPublicOrigin,
        })
      : [],
    replyGroups,
    resumes: findResumes(fragment ? flattenParts(fragment.source) : parts),
  };
}
