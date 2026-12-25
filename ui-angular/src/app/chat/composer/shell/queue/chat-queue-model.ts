import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { chatQueueMovableSegments, isMovableChatQueueItem } from "@ui/lib/chat/chat-queue-order.ts";
import type { ChatQueueDisplayItem, ChatQueueItem } from "@ui/lib/chat/chat-types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  isQueuedSendInlineState,
  shouldRenderQueuedSendInThread,
} from "@ui/pages/chat/chat-progress.ts";
import { isChatSendReconnecting } from "@ui/pages/chat/chat-send-presentation.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";

registerEnglishCatalog(registerChatComposerEnglish);

/** What a list of queued messages needs, named like the props of a composer. */
export interface ChatQueueControls {
  readonly queue: ChatQueueItem[];
  /** The queue with the messages that wait at the gateway. */
  readonly displayQueue?: ChatQueueDisplayItem[];
  readonly connected?: boolean;
  readonly offline?: boolean;
  readonly canAbort?: boolean;
  readonly canRemoveServerQueued?: boolean;
  readonly pausedQueueIds?: ReadonlySet<string>;
  readonly queuedEdit?: ChatComposerProps["queuedEdit"];
  readonly sendShortcut?: ChatComposerProps["sendShortcut"];
  readonly onQueueRetry?: (id: string) => void;
  readonly onQueueSteer?: (id: string) => void;
  readonly onQueueMove?: (id: string, targetId: string) => void;
  readonly onQueueResume?: () => void;
  readonly onQueueClear?: () => void;
  readonly onQueueRemove: (id: string) => void;
  readonly onQueueCopy?: (id: string) => void;
}

export interface QueueList {
  readonly items: readonly ChatQueueDisplayItem[];
  /** The runs of messages that can change places with each other. */
  readonly segments: readonly (readonly string[])[];
  /** Whether the rows have a handle at all. */
  readonly sortable: boolean;
  /** Only some of the messages wait because of "Stop". */
  readonly mixedPause: boolean;
  readonly state: { readonly tone: "warn" | "paused"; readonly label: string } | null;
}

export function queueList(controls: ChatQueueControls): QueueList {
  const { queue, queuedEdit: edit, pausedQueueIds } = controls;
  const items = (controls.displayQueue ?? queue).filter(
    (item) =>
      item.sendState !== "submitting" &&
      item.sendState !== "sending" &&
      !shouldRenderQueuedSendInThread(item),
  );
  // A message that is being edited stays, also when it was sent meanwhile.
  const source = edit?.source;
  if (source && edit.editingId === source.id && !items.some(({ id }) => id === source.id)) {
    items.push(source);
  }
  const visible = new Set(items.map(({ id }) => id));
  const paused = items.filter(({ id }) => pausedQueueIds?.has(id)).length;
  const mixedPause = paused > 0 && paused < items.length;
  const head = queue.find((item) => item.sendState !== "failed" || item.localCommandName);
  return {
    items,
    segments: chatQueueMovableSegments(
      queue,
      (item) => visible.has(item.id) && isMovableChatQueueItem(item) && item.id !== edit?.editingId,
    ).map((rows) => rows.map(({ id }) => id)),
    sortable: items.filter(isMovableChatQueueItem).length > 1,
    mixedPause,
    state:
      head?.sendState === "held" && isQueuedSendInlineState(head)
        ? { tone: "warn", label: t("chat.queue.states.blockedByReview") }
        : paused > 0
          ? {
              tone: "paused",
              label: t(
                mixedPause
                  ? "chat.queue.states.somePausedByStop"
                  : "chat.queue.states.pausedByStop",
                { count: String(paused) },
              ),
            }
          : null,
  };
}

export function isQueueItemFailed(item: ChatQueueDisplayItem): boolean {
  return item.sendState === "failed" || item.sendState === "held";
}

export function isQueueItemReconnecting(
  item: ChatQueueDisplayItem,
  { offline, connected }: ChatQueueControls,
): boolean {
  return (
    !item.serverQueued &&
    !isQueueItemFailed(item) &&
    (offline === true || isChatSendReconnecting(item.sendState, connected))
  );
}

/** Why the message still waits. Null for one that is simply next. */
export function queueItemState(
  item: ChatQueueDisplayItem,
  controls: ChatQueueControls,
  mixedPause: boolean,
): string | null {
  if (item.cancelled) {
    return t("chat.queue.notSent");
  }
  if (item.waitingFor === "automation") {
    return t("chat.queue.states.waitingForAutomation");
  }
  if (item.waitingFor === "background") {
    return t("chat.queue.states.waitingForBackground");
  }
  if (item.serverQueued) {
    return t("chat.queue.states.followup");
  }
  if (isQueueItemReconnecting(item, controls)) {
    return t("chat.queue.states.waitingForReconnect");
  }
  switch (item.sendState) {
    case "executing-command":
      return t("chat.queue.states.runningCommand");
    case "held":
      return t("chat.queue.states.needsReview");
    case "failed":
      return t("common.failed");
    default:
      return mixedPause && !controls.pausedQueueIds?.has(item.id) && item.queueMode !== "steer"
        ? t("chat.queue.states.followup")
        : null;
  }
}
