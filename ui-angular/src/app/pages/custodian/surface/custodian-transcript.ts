import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { resolveMessageDisplayMarkdown } from "@ui/lib/chat/message-display.ts";
import { normalizeMessage } from "@ui/lib/chat/message-normalizer.ts";
import { resolveMessageVisibleContent } from "@ui/lib/chat/message-visibility.ts";
import type { CustodianMessage } from "@ui/pages/custodian/transcript.ts";

const OPERATION_APPROVAL = "operation-approval";

export const isOperationApproval = (message: CustodianMessage) =>
  message.question?.id === OPERATION_APPROVAL;

/** The text without the approval question, which its card shows in full and outside Markdown. */
function visibleText(message: CustodianMessage): string {
  const approval = isOperationApproval(message) ? message.question?.question : undefined;
  if (!approval) {
    return message.text;
  }
  if (message.text === approval) {
    return "";
  }
  const suffix = `\n\n${approval}`;
  return message.text.endsWith(suffix) ? message.text.slice(0, -suffix.length) : message.text;
}

function toMessageGroup(message: CustodianMessage, text: string): MessageGroup {
  const key = `msg-${message.id}`;
  const rawMessage = { role: message.role, content: text };
  const normalized = normalizeMessage(rawMessage);
  const visibleContent = resolveMessageVisibleContent(rawMessage, normalized);
  return {
    kind: "group",
    key,
    role: message.role,
    messages: [
      {
        message: rawMessage,
        key,
        hasVisibleContent:
          visibleContent === "non-text" ||
          Boolean(resolveMessageDisplayMarkdown(rawMessage, normalized).trim()),
      },
    ],
    visibleContent,
    timestamp: message.at,
    isStreaming: false,
  };
}

const groups = new WeakMap<CustodianMessage, { text: string; group: MessageGroup | null }>();

/** Null when only the card has something to show. The store publishes on every key press. */
export function custodianMessageGroup(message: CustodianMessage): MessageGroup | null {
  const text = visibleText(message);
  const known = groups.get(message);
  if (known?.text === text) {
    return known.group;
  }
  const group = text ? toMessageGroup(message, text) : null;
  groups.set(message, { text, group });
  return group;
}
