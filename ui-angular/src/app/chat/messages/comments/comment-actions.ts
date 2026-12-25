import type { ChatAttachment, ChatSelectionAnnotation } from "@ui/lib/chat/chat-types.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import type { ChatCommentAction } from "@ui/pages/chat/components/chat-comment-action.ts";

export type { ChatCommentAction };

export type CommentAttachment = ChatAttachment & {
  readonly selectionAnnotation: ChatSelectionAnnotation;
};

/** Asks the ChatCommentController of the pane around the element to change a comment. */
export function dispatchChatCommentAction(
  event: Event,
  id: string | undefined,
  action: ChatCommentAction["action"],
  context?: Pick<ChatCommentAction, "anchor" | "focusDelete">,
): void {
  event.currentTarget?.dispatchEvent(
    new CustomEvent<ChatCommentAction>("openclaw-comment-action", {
      bubbles: true,
      composed: true,
      detail: { id, action, ...context },
    }),
  );
}

export function isCommentAttachment(item: ChatAttachment): item is CommentAttachment {
  return Boolean(item.selectionAnnotation);
}

/** The comments of a draft that go to a session, or that quote it with `scope` "source". */
export function currentChatComments(
  attachments: readonly ChatAttachment[],
  sessionKey: string,
  scope: "source" | "destination" = "destination",
): CommentAttachment[] {
  return attachments.filter(isCommentAttachment).filter(({ selectionAnnotation: annotation }) => {
    const destination = scope === "destination" && annotation.destinationSessionKey;
    return areUiSessionKeysEquivalent(destination || annotation.sessionKey, sessionKey);
  });
}
