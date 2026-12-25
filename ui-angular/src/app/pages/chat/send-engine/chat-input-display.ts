import type { ChatQueueDisplayItem } from "@ui/lib/chat/chat-types.ts";
import {
  buildPendingInputQueueItems,
  getChatPendingInputs,
  isPendingInputDismissHidden,
} from "@ui/pages/chat/chat-pending-inputs.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { shouldRenderQueuedSendInThread } from "@ui/pages/chat/chat-progress.ts";
import { selectChatInputDisplay } from "@ui/pages/chat/history-merge.ts";
import { activeQueuedMessageEdit } from "@ui/pages/chat/queued-message-edit.ts";

type PendingInput = NonNullable<ReturnType<typeof getChatPendingInputs>>["queuedInputs"][number];

export interface ChatInputDisplay {
  /** Input the Gateway holds, for the thread. */
  readonly inputs: readonly PendingInput[];
  /** Input waiting on the Gateway, then messages waiting in this browser. */
  readonly queue: readonly ChatQueueDisplayItem[];
  /** The part of the queue that the thread does not show, plus the row being edited. */
  readonly rows: readonly ChatQueueDisplayItem[];
}

const PENDING_INPUT_ROW = "pending-input:";

/** The input behind a queue row that the Gateway holds. */
export function pendingInputId(rowId: string): string | undefined {
  return rowId.startsWith(PENDING_INPUT_ROW) ? rowId.slice(PENDING_INPUT_ROW.length) : undefined;
}

/** The input part of chat-view-frame.ts and chat-composer-queue.tsx in ui/src/pages/chat. */
export function chatInputDisplay(state: ChatPageHost): ChatInputDisplay {
  const pending = getChatPendingInputs(state);
  const inputs = pending
    ? [
        ...pending.page.items.filter(
          (input) => !input.queued && !isPendingInputDismissHidden(pending, input.id),
        ),
        ...pending.queuedInputs,
      ]
    : [];
  const shown = selectChatInputDisplay(state.chatMessages, state.chatQueue, inputs);
  const revoked = inputs.filter(
    (input) => input.state === "cancelled" && input.endCause === "revoked",
  );
  const queue: ChatQueueDisplayItem[] = [
    ...buildPendingInputQueueItems([...shown.queuedInputs, ...revoked], pending?.cancelling),
    ...shown.queue,
  ];
  const rows = queue.filter(
    (item) =>
      item.sendState !== "submitting" &&
      item.sendState !== "sending" &&
      !shouldRenderQueuedSendInThread(item),
  );
  const edited = activeQueuedMessageEdit(state)?.source;
  if (edited && !rows.some((item) => item.id === edited.id)) {
    rows.push(edited);
  }
  return { inputs, queue, rows };
}
