import { promptComposerNotifications } from "@ui/app/notifications-auto-prompt.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { parseSlashCommand } from "@ui/lib/chat/commands.ts";
import { setChatError } from "@ui/pages/chat/chat-history-state.ts";
import { cancelPendingQueuedChatInput } from "@ui/pages/chat/chat-history-actions.ts";
import { locateVisibleQueuedMessage, removeQueuedMessage } from "@ui/pages/chat/chat-queue.ts";
import {
  moveQueuedChatMessage,
  resumeStoredChatOutboxes,
  retryQueuedChatMessage,
  steerQueuedChatMessage,
} from "@ui/pages/chat/chat-send-actions.ts";
import { handleSendChat } from "@ui/pages/chat/chat-send-submit.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  activeQueuedMessageEdit,
  beginQueuedMessageEdit,
  cancelQueuedMessageEdit,
  isQueuedMessageBeingEdited,
  QUEUED_MESSAGE_EDIT_CONFLICT_ERROR,
  QUEUED_MESSAGE_REMOVAL_CONFLICT_ERROR,
  updateQueuedMessageEdit,
} from "@ui/pages/chat/queued-message-edit.ts";
import { handleAbortChat } from "@ui/pages/chat/run-lifecycle.ts";

registerChatComposerEnglish();

export type ChatNotificationsContext = Parameters<typeof promptComposerNotifications>[0];

export type ChatSendHandlers = Pick<
  ChatPageHost,
  | "handleSendChat"
  | "handleAbortChat"
  | "removeQueuedMessage"
  | "retryQueuedChatMessage"
  | "steerQueuedChatMessage"
  | "moveQueuedChatMessage"
  | "editQueuedChatMessage"
  | "updateQueuedChatMessageEdit"
  | "submitQueuedChatMessageEdit"
  | "cancelQueuedChatMessageEdit"
>;

/**
 * The send and queue methods of a chat page state, bound to it. ui/src code calls them on the
 * state itself, so the page state must hold them before anything can send.
 */
export function createChatSendHandlers(
  state: ChatPageHost,
  notifications: ChatNotificationsContext,
): ChatSendHandlers {
  return {
    handleSendChat: (messageOverride, options, submissionAction) => {
      const message = messageOverride ?? state.chatMessage;
      const onOutboxAdmitted = promptComposerNotifications(
        notifications,
        {
          connected: state.connected,
          directComposerSend: messageOverride === undefined && options === undefined,
          message,
          hasAttachments: state.chatAttachments.length > 0,
          isCommand: parseSlashCommand(message) !== null,
        },
        true,
      );
      return handleSendChat(
        state,
        messageOverride,
        onOutboxAdmitted ? { onOutboxAdmitted } : options,
        submissionAction,
      );
    },
    handleAbortChat: (options) => handleAbortChat(state, options),
    removeQueuedMessage: (id, source = "remove") => {
      if (cancelPendingQueuedChatInput(state, id) || !locateVisibleQueuedMessage(state, id)) {
        return;
      }
      if (isQueuedMessageBeingEdited(state, id)) {
        setChatError(state, QUEUED_MESSAGE_REMOVAL_CONFLICT_ERROR);
        return;
      }
      const outcome = removeQueuedMessage(state, id, { discard: true });
      if (outcome === "removed") {
        setChatError(state, null);
        void resumeStoredChatOutboxes(state);
      } else if (outcome === "rejected") {
        setChatError(
          state,
          t(source === "discard" ? "chat.queue.discardFailed" : "chat.queue.removeFailed"),
        );
      }
    },
    retryQueuedChatMessage: (id) => retryQueuedChatMessage(state, id, { source: "user" }),
    steerQueuedChatMessage: (id) => steerQueuedChatMessage(state, id),
    moveQueuedChatMessage: (id, targetId) => {
      if (locateVisibleQueuedMessage(state, id) && locateVisibleQueuedMessage(state, targetId)) {
        moveQueuedChatMessage(state, id, targetId);
      }
    },
    editQueuedChatMessage: (id) => {
      if (beginQueuedMessageEdit(state, id) === "unavailable") {
        setChatError(state, QUEUED_MESSAGE_EDIT_CONFLICT_ERROR);
        return;
      }
      for (const key of ["lastError", "chatError"] as const) {
        if (state[key] === QUEUED_MESSAGE_EDIT_CONFLICT_ERROR) {
          state[key] = null;
        }
      }
    },
    updateQueuedChatMessageEdit: (draftText, mentions) => {
      updateQueuedMessageEdit(state, draftText, mentions);
    },
    submitQueuedChatMessageEdit: () => {
      const edit = activeQueuedMessageEdit(state);
      if (!edit) {
        return;
      }
      void state
        .handleSendChat(edit.draftText, {
          attachmentsOverride: [...edit.attachments],
          mentionsOverride: edit.mentions,
          resumeQueuedMessageEditId: edit.id,
        })
        .catch(() => undefined);
    },
    cancelQueuedChatMessageEdit: () => {
      if (cancelQueuedMessageEdit(state)) {
        void resumeStoredChatOutboxes(state);
      }
    },
  };
}
