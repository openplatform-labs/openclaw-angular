import { afterRenderEffect, computed, DestroyRef, untracked, type Signal } from "@angular/core";
import { getChatPendingInputs } from "@ui/pages/chat/chat-pending-inputs.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  canAutoFollowChat,
  cancelChatScroll,
  handleChatScroll,
  handleChatScrollTakeover,
  lockChatScroll,
  resetChatScroll,
  scheduleChatScroll,
  scheduleCommittedChatScroll,
  type ChatScrollHost,
} from "@ui/pages/chat/scroll.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { projectChatFields } from "../platform/chat-field-projection";
import type { ChatRunView } from "../run-engine";

export interface ChatScrollState {
  /** The reader moved away from the end, or a control locked the view: new rows do not scroll. */
  readonly followLocked: Signal<boolean>;
  readonly readingHistory: Signal<boolean>;
  /** Shows the scroll-to-latest button. */
  readonly newMessagesBelow: Signal<boolean>;
  /** Not tracked: it also depends on a scroll that is still queued. */
  canFollowEnd(): boolean;
  scrollToLatest(options?: { smooth?: boolean }): void;
  /** Follows changed content after the next render, unless the reader holds the position. */
  contentChanged(): void;
  /** Follows a row or viewport that changed its height, such as the row of a streamed reply. */
  resized(): void;
  handleScroll(event: Event): void;
  readerTookOver(towardEnd?: boolean): void;
  lock(): void;
}

/**
 * Signals and actions over the scroll fields of the pane state, which the ui/src engine reads
 * and writes itself. The rules are those of ui/src/pages/chat/scroll.ts.
 */
export function createChatScrollState(
  host: ChatScrollHost,
  options?: AdapterOptions,
): ChatScrollState {
  const injector = adapterInjector(createChatScrollState, options);
  projectChatFields(host, ["chatFollowLocked", "chatReadingHistory", "chatNewMessagesBelow"]);
  injector.get(DestroyRef).onDestroy(() => cancelChatScroll(host));
  return {
    followLocked: computed(() => host.chatFollowLocked),
    readingHistory: computed(() => host.chatReadingHistory),
    newMessagesBelow: computed(() => host.chatNewMessagesBelow),
    canFollowEnd: () => canAutoFollowChat(host),
    scrollToLatest(scroll) {
      resetChatScroll(host);
      scheduleChatScroll(host, true, Boolean(scroll?.smooth), { source: "manual" });
    },
    contentChanged: () => scheduleChatScroll(host),
    resized: () => scheduleCommittedChatScroll(host, false, false, { source: "resize" }),
    handleScroll: (event) => handleChatScroll(host, event),
    readerTookOver: (towardEnd) => handleChatScrollTakeover(host, towardEnd),
    lock: () => lockChatScroll(host),
  };
}

export type ChatFollowOptions = {
  host: ChatPageHost;
  run: Pick<ChatRunView, "run" | "nonText">;
  /** Captions of a running voice Talk, which are shown below the transcript. */
  captions?: () => readonly unknown[];
};

/**
 * Scrolls to the end when the transcript changed and the reader is there, and otherwise notes that
 * something new is below. Text that streams into a row is not handled here: the view reports the
 * height of that row through `resized`. Needs an injection context and, to notice a transcript
 * that is rendered later, a `chatScrollElement` that reads a signal.
 */
export function followChatTranscript({ host, run, captions }: ChatFollowOptions): void {
  projectChatFields(host, ["chatLoading"]);
  const read = () => {
    const values = run.run();
    return {
      content: [
        getChatPendingInputs(host)?.page,
        values.chatMessages,
        run.nonText().chatToolMessages,
        values.chatStreamSegments,
        values.chatReasoning,
        values.guardianNotices,
        captions?.(),
      ],
      tools: values.chatToolMessages,
      stream: values.chatStream ?? null,
      loading: host.chatLoading,
    };
  };
  let previous = untracked(read);
  let pending: { force: boolean; contentChanged: boolean } | undefined;

  const capture = (next: typeof previous) => {
    const before = previous;
    previous = next;
    const contentChanged = next.content.some((source, index) => source !== before.content[index]);
    const streamChanged = next.stream !== before.stream;
    const streamStarted = before.stream === null && next.stream !== null;
    const streamEnded = before.stream !== null && next.stream === null;
    if (!contentChanged && next.loading === before.loading && !streamStarted && !streamEnded) {
      if (host.chatFollowLocked && (streamChanged || next.tools !== before.tools)) {
        host.chatNewMessagesBelow = true;
      }
      return;
    }
    pending = {
      contentChanged: pending?.contentChanged || contentChanged || streamChanged,
      force:
        pending?.force ||
        (before.loading && !next.loading) ||
        streamStarted ||
        !host.chatHasAutoScrolled,
    };
  };

  afterRenderEffect({
    mixedReadWrite: () => {
      const next = read();
      const rendered = Boolean(host.chatScrollElement?.());
      untracked(() => {
        capture(next);
        if (pending && rendered) {
          const { force, contentChanged } = pending;
          pending = undefined;
          scheduleCommittedChatScroll(host, force, host.chatHasAutoScrolled, { contentChanged });
        }
      });
    },
  });
}
