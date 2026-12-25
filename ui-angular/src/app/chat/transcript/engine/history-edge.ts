import { DestroyRef, effect, untracked } from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import {
  CHAT_HISTORY_INTENT_IDLE_MS,
  CHAT_HISTORY_PREFETCH_EDGE_PX,
} from "@ui/pages/chat/chat-pane-shared.ts";
import { TranscriptHistoryInput } from "@ui/pages/chat/chat-scroll-input.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { ChatTranscript } from "@ui/pages/chat/components/chat-transcript-controller.ts";
import type { TranscriptViewportMeasurement } from "@ui/pages/chat/components/chat-transcript-scroll-events.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { OlderHistory } from "../../../pages/chat/run-engine";
import { createDocumentVisibility } from "../../../pages/chat/thread-model/document-visibility";

const COMPACT_FILL_RELEASE_MS = 2_000;

export type TranscriptHistoryEdgeOptions = AdapterOptions & {
  /** The pane state itself: its history requests are looked up by this object. */
  host: ChatPageHost;
  older: OlderHistory;
  /** The transcript itself is on screen. Hidden panes load nothing by themselves. */
  presented: () => boolean;
};

type EdgeTranscript = Pick<
  ChatTranscript,
  | "scrollElement"
  | "hasMessageRows"
  | "observedScrollTop"
  | "isPositionSettled"
  | "isProgrammaticScroll"
  | "isMaintenanceScroll"
  | "cancelScroll"
>;

/** Loads older messages before the reader gets to the first one that is loaded. */
export type TranscriptHistoryEdge = {
  /** Loads if the position asks for it. True: a first page is worth waiting for. */
  evaluate(beforeInitialReveal?: boolean): boolean;
  /** Evaluates in the next frame, after a render. */
  rendered(): void;
  /** Wheel, touch and key events of the transcript, also where it cannot scroll further up. */
  intent(event: Event): void;
  /** Reports a scroll before the follow state handles it. */
  scrolled(viewport: TranscriptViewportMeasurement): void;
  /** A read was dropped, so the viewport may fill itself again. */
  allowViewportFill(): void;
  /** For another conversation. The older history itself is reset by its owner. */
  reset(): void;
};

/**
 * The automatic paging of ui/src/pages/chat/chat-pane-history.ts. The engine keeps the row under
 * the reader in place while a page is added above it.
 */
export function createTranscriptHistoryEdge(
  options: TranscriptHistoryEdgeOptions,
  transcript: EdgeTranscript,
): TranscriptHistoryEdge {
  const injector = adapterInjector(createTranscriptHistoryEdge, options);
  const { host, older } = options;
  const documentVisible = createDocumentVisibility({ injector });
  const input = new TranscriptHistoryInput();
  const layoutOwner = {};
  let viewportFilled = false;
  let readerIntent = false;
  let intentTimer: number | undefined;
  let lastScrollTop: number | null = null;
  let destroyed = false;

  const evaluate = (beforeInitialReveal = false): boolean => {
    if (destroyed || (!beforeInitialReveal && !readerIntent && viewportFilled)) {
      return false;
    }
    const loading = untracked(older.loading);
    const requests = chatHistoryRequests(host);
    const compact =
      !readerIntent &&
      requests.compactOpeningSessionKey === host.sessionKey &&
      transcript.hasMessageRows;
    const background = compact && (requests.compactOpeningMs ?? 0) >= COMPACT_FILL_RELEASE_MS;
    if (beforeInitialReveal && (!compact || viewportFilled)) {
      return compact && !background && loading;
    }
    const root = transcript.scrollElement;
    if (
      !root ||
      !untracked(() => options.presented() && documentVisible()) ||
      !host.connected ||
      !untracked(older.hasOlder) ||
      (!beforeInitialReveal && !transcript.isPositionSettled) ||
      loading ||
      untracked(older.autoLoadBlocked)
    ) {
      return false;
    }
    lastScrollTop ??= root.scrollTop;
    if (readerIntent) {
      if (root.scrollTop > CHAT_HISTORY_PREFETCH_EDGE_PX) {
        return false;
      }
      readerIntent = false;
      void older.load();
      return true;
    }
    if (
      (transcript.observedScrollTop ?? 0) >= 1 ||
      root.clientHeight <= 0 ||
      root.scrollHeight > root.clientHeight
    ) {
      return false;
    }
    viewportFilled = true;
    void older.load({ readerIntent: false, compactFill: compact, background });
    return !background;
  };

  /** One continuous movement asks once, however many events it has. */
  const takeIntent = () => {
    const fresh = intentTimer === undefined;
    window.clearTimeout(intentTimer);
    intentTimer = window.setTimeout(() => {
      intentTimer = undefined;
    }, CHAT_HISTORY_INTENT_IDLE_MS);
    return fresh;
  };
  const moved = (upward: boolean) => {
    if (!upward) {
      readerIntent = false;
    } else if (takeIntent()) {
      older.allowAutoLoad();
      readerIntent = true;
    }
  };

  effect(
    () => {
      if (older.error()) {
        // The page did not arrive: the next scroll event starts from here.
        untracked(() => (lastScrollTop = transcript.scrollElement?.scrollTop ?? null));
      }
    },
    { injector },
  );
  const reset = () => {
    readerIntent = false;
    viewportFilled = false;
    lastScrollTop = null;
    input.reset();
    window.clearTimeout(intentTimer);
    intentTimer = undefined;
  };
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    reset();
    cancelLayout(layoutOwner);
  });

  return {
    evaluate,
    rendered: () => scheduleLayout(layoutOwner, () => void evaluate()),
    intent(event) {
      const root = transcript.scrollElement;
      if (!root || !input.isUpward(event, root)) {
        return;
      }
      lastScrollTop = root.scrollTop;
      if (root.scrollTop <= CHAT_HISTORY_PREFETCH_EDGE_PX) {
        transcript.cancelScroll();
      }
      moved(true);
      evaluate();
    },
    scrolled({ scrollTop, scrollHeight, clientHeight }) {
      const previous = lastScrollTop;
      lastScrollTop = scrollTop;
      if (
        previous !== null &&
        scrollTop !== previous &&
        transcript.isPositionSettled &&
        !untracked(older.loading) &&
        !transcript.isProgrammaticScroll &&
        !transcript.isMaintenanceScroll
      ) {
        moved(scrollTop < previous && scrollTop < scrollHeight - clientHeight);
      }
      evaluate();
    },
    allowViewportFill() {
      viewportFilled = false;
    },
    reset,
  };
}
