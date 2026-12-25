import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { AgentsListResult } from "@ui/api/types.ts";
import type { AgentSelectOption } from "@ui/components/agent-select-types.ts";
import { extractText } from "@ui/lib/chat/message-extract.ts";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { formatSenderLabel } from "@ui/lib/chat/sender-label.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";

export const SUMMARY_LENGTH = 20;

export type SummaryMessage = {
  readonly text: string;
  readonly label: string;
  readonly role: "user" | "assistant";
  readonly sender: ReturnType<typeof normalizeMessage>["sender"];
  /** Set when an agent wrote it. */
  readonly agent: (AgentSelectOption & { readonly value: string }) | undefined;
  readonly time: Date | undefined;
};

/** What people and agents said to each other. Tools, thoughts and context stay out. */
export function summarizeMessages(
  messages: readonly unknown[],
  session: BoardGetParams,
  agents: AgentsListResult["agents"],
): SummaryMessage[] {
  return messages.slice(-SUMMARY_LENGTH).flatMap((message) => {
    if (!isRecord(message) || (message["role"] !== "user" && message["role"] !== "assistant")) {
      return [];
    }
    const role = message["role"];
    const selected = extractText(message);
    if (!selected) {
      return [];
    }
    const text = normalizeMessage({ role, content: selected })
      .content.flatMap((block) => (block.type === "text" && block.text ? [block.text] : []))
      .join("\n");
    if (!text) {
      return [];
    }
    const { sender, senderSession } = normalizeMessage(message);
    const agentId = senderSession
      ? (senderSession.agentId ?? parseAgentSessionKey(senderSession.sessionKey)?.agentId)
      : role === "assistant"
        ? (session.agentId ?? parseAgentSessionKey(session.sessionKey)?.agentId)
        : undefined;
    const row = agentId ? agents.find((agent) => agent.id === agentId) : undefined;
    const label =
      formatSenderLabel(sender) ??
      row?.name ??
      row?.identity?.name ??
      (agentId || t(role === "user" ? "sessionsView.user" : "sessionsView.assistant"));
    return [
      {
        text,
        label,
        role,
        sender,
        agent: agentId ? { value: agentId, label, agent: row ?? { id: agentId } } : undefined,
        time: readTime(message["timestamp"]),
      },
    ];
  });
}

function readTime(timestamp: unknown): Date | undefined {
  const time = typeof timestamp === "number" ? new Date(timestamp) : undefined;
  return time && Number.isFinite(time.getTime()) ? time : undefined;
}
