import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { CHAT_PENDING_INPUT_MESSAGE_PREFIX } from "@openclaw/gateway-protocol/schema/chat-history-constants";
import type { ChatItem, NormalizedMessage } from "@ui/lib/chat/chat-types.ts";
import {
  prepareChatMessageRender,
  type ChatMessageRenderPreparation,
} from "@ui/lib/chat/message-display.ts";
import { normalizeRoleForGrouping } from "@ui/lib/chat/message-normalizer.ts";
import type { ChatDisplayFacts } from "@ui/lib/chat/row-display-facts.ts";
import { stripThinkingTags } from "@ui/lib/strip-thinking-tags.ts";
import { assistantMessageCanOwnTurnActions } from "@ui/pages/chat/chat-assistant-reply.ts";
import {
  resolveFullMessageRecovery,
  resolveSourceMessageId,
  type AssistantMessageExpansionState,
} from "@ui/pages/chat/chat-message-recovery.ts";
import { persistedMessageEntryId } from "@ui/pages/chat/chat-thread-items.ts";
import type {
  MessageActionDetails,
  MessageReplyTarget,
} from "@ui/pages/chat/components/chat-message-markdown.types.ts";
import { extractMessageMediaText } from "@ui/pages/chat/components/chat-message-media-projection.ts";
import {
  hasActionRowReactionPicker,
  type MessageReactionOptions,
} from "@ui/pages/chat/components/chat-message-reaction-model.ts";

type StreamPart = Extract<ChatItem, { kind: "stream" }>;

export const FULL_MESSAGE_RETRY_REVISION_LIMIT = 6;

const streamPreparations = new WeakMap<StreamPart, ChatMessageRenderPreparation>();

/**
 * Substitute for the logic of ui/src/pages/chat/components/chat-message-markdown-view.tsx: what a
 * message offers to copy, read aloud, answer and expand. Its buttons are views.
 */
export function prepareChatStreamRender(part: StreamPart): ChatMessageRenderPreparation {
  let prepared = streamPreparations.get(part);
  if (!prepared) {
    prepared = prepareChatMessageRender({
      role: "assistant",
      content: [
        ...(part.thinking ? [{ type: "thinking", thinking: part.thinking }] : []),
        { type: "text", text: part.text },
      ],
      timestamp: part.startedAt,
    });
    streamPreparations.set(part, prepared);
  }
  return prepared;
}

export function resolveMessageReplyText(
  message: unknown,
  normalizedMessage: NormalizedMessage,
  markdown: string,
): string {
  return markdown || extractMessageMediaText(message, normalizedMessage.content);
}

export function resolveMessageActionDetails(
  { message, normalizedMessage, displayMarkdown }: ChatMessageRenderPreparation,
  params: {
    messageId: string;
    canFetchFullMessage?: boolean;
    displayFacts?: ChatDisplayFacts;
    getAssistantMessageExpansion?: (
      messageId: string,
    ) => AssistantMessageExpansionState | undefined;
    onReply?: (target: MessageReplyTarget) => void;
    senderLabel: string;
  },
): MessageActionDetails | null {
  const { messageId, onReply, senderLabel } = params;
  const normalizedRole = normalizeRoleForGrouping(normalizedMessage.role);
  const role =
    normalizedRole === "tool" &&
    asNullableRecord(message)?.["role"] === "assistant" &&
    assistantMessageCanOwnTurnActions(message)
      ? "assistant"
      : normalizedRole;
  const pendingInput =
    resolveSourceMessageId(message)?.startsWith(CHAT_PENDING_INPUT_MESSAGE_PREFIX) === true;
  const fullMessage = resolveFullMessageRecovery(message, role, params);
  const expansion = fullMessage?.state;
  const expandedMarkdown = expansion?.status === "loaded" ? expansion.markdown : displayMarkdown;
  const visibleMarkdown =
    role === "assistant" && expansion?.status === "loaded"
      ? stripThinkingTags(expandedMarkdown)
      : expandedMarkdown;
  const isConversationMessage = role === "assistant" || role === "user";
  const markdown = isConversationMessage || pendingInput ? visibleMarkdown : undefined;
  const copyMarkdown = resolveMessageReplyText(message, normalizedMessage, visibleMarkdown);
  const replyText = onReply && !pendingInput ? truncateUtf16Safe(copyMarkdown, 500) : "";
  const sourceMessageId = persistedMessageEntryId(message);
  const reactionMessageId = isConversationMessage && !pendingInput ? sourceMessageId : null;
  if (!copyMarkdown && !markdown && !replyText && !fullMessage && !reactionMessageId) {
    return null;
  }
  return {
    copyMarkdown,
    ...(role === "assistant" && visibleMarkdown ? { readAloudText: visibleMarkdown } : {}),
    ...(reactionMessageId ? { reactionMessageId } : {}),
    ...(markdown === undefined ? {} : { markdown }),
    fullMessage,
    ...(replyText
      ? {
          replyTarget: {
            messageId,
            text: replyText,
            senderLabel,
            ...(sourceMessageId ? { sourceMessageId } : {}),
          },
        }
      : {}),
  };
}

export type MessageActionOptions = MessageReactionOptions & {
  agentId?: string;
  sessionKey?: string;
  onReply?: (target: MessageReplyTarget) => void;
};

export function hasMessageActionButtons(
  details: MessageActionDetails | null | undefined,
  options: MessageActionOptions,
): details is MessageActionDetails {
  return Boolean(
    details &&
    (details.markdown ||
      (details.replyTarget && options.onReply) ||
      hasActionRowReactionPicker(details.reactionMessageId, options)),
  );
}
