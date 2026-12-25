import { isTranscriptArtifactProvider } from "@openclaw/agent-core/harness/session/transcript-model";
import { asNullableRecord, asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";

/** Model, tokens and cost of the replies in one group. */
export type MessageGroupMeta = {
  usageUnavailable?: true;
  generationTokensPerSecond?: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
  costPartial?: true;
  model: string | null;
  contextPercent: number | null;
};

const amount = (value: unknown): number => (typeof value === "number" ? value : 0);

/** Substitute for the logic of ui/src/pages/chat/components/chat-message-timestamp-view.tsx. */
export function extractGroupMeta(
  group: MessageGroup,
  contextWindow: number | null,
): MessageGroupMeta | null {
  const totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
  let costPartial = false;
  let model: string | null = null;
  let hasUsage = false;
  let promptTokens = 0;
  let usageUnavailable = false;
  let generationTokensPerSecond: number | undefined;

  for (const { message: source } of group.messages) {
    const message = asNullableRecord(source);
    if (message?.["role"] !== "assistant") {
      continue;
    }
    const usage = asNullableRecord(message["usage"]);
    const reportUnavailable = asNullableRecord(usage?.["usageReport"])?.["state"] === "unavailable";
    // A transcript notice made no model call: it names no model and adds no usage. An interrupted
    // partial is saved the same way and still reports that its usage is unavailable.
    if (isTranscriptArtifactProvider(message["provider"])) {
      usageUnavailable ||= reportUnavailable;
      continue;
    }
    if (typeof message["model"] === "string") {
      model = message["model"];
    }
    const rate = usage?.["generationTokensPerSecond"];
    generationTokensPerSecond =
      group.isStreaming ||
      message["stopReason"] === "error" ||
      message["stopReason"] === "aborted" ||
      typeof rate !== "number"
        ? undefined
        : rate;
    if (reportUnavailable) {
      usageUnavailable = true;
      continue;
    }
    if (usage) {
      hasUsage = true;
      totals.input += amount(usage["input"]);
      totals.output += amount(usage["output"]);
      totals.cacheRead += amount(usage["cacheRead"]);
      totals.cacheWrite += amount(usage["cacheWrite"]);
      // Context size is the reply's own snapshot, never billing totals. Replies saved without one
      // show no context percentage.
      const context = asOptionalRecord(usage["contextUsage"]);
      if (context?.["state"] === "available") {
        promptTokens = Math.max(promptTokens, amount(context["promptTokens"]));
      }
    }
    const cost = asNullableRecord(usage?.["cost"] ?? message["cost"]);
    totals.cost += amount(cost?.["total"]);
    costPartial ||= cost?.["status"] === "partial" || cost?.["status"] === "unavailable";
  }

  if (usageUnavailable) {
    return {
      usageUnavailable: true,
      generationTokensPerSecond,
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      cost: 0,
      model,
      contextPercent: null,
    };
  }
  if (!hasUsage && !model) {
    return null;
  }
  return {
    ...totals,
    ...(costPartial ? { costPartial } : {}),
    model,
    contextPercent:
      contextWindow && promptTokens > 0
        ? Math.min(Math.round((promptTokens / contextWindow) * 100), 100)
        : null,
    generationTokensPerSecond,
  };
}
