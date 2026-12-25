import {
  computed,
  DestroyRef,
  Injector,
  runInInjectionContext,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  createChatTranscript,
  type ChatTranscript,
} from "@ui/pages/chat/components/chat-transcript-controller.ts";
import {
  captureChatSessionScrollPosition,
  readTranscriptViewport,
} from "@ui/pages/chat/components/chat-transcript-scroll-events.ts";
import type {
  ChatTranscriptSession,
  TranscriptCallbacks,
} from "@ui/pages/chat/components/chat-transcript-session.ts";
import { type ChatScrollHost, saveChatSessionScrollPosition } from "@ui/pages/chat/scroll.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import type { ChatScrollState } from "../../../pages/chat/thread-model";
import {
  createTranscriptHistoryEdge,
  type TranscriptHistoryEdge,
  type TranscriptHistoryEdgeOptions,
} from "./history-edge";

/** Fields of the pane state through which ui/src scrolls the transcript. */
type TranscriptScrollHooks = Pick<
  ChatPageHost,
  | "chatIsProgrammaticScroll"
  | "chatIsMaintenanceScroll"
  | "chatIsTranscriptFiltered"
  | "chatScrollElement"
  | "chatScrollToEnd"
  | "chatCancelScroll"
>;

const SETTLED_FRAMES = 3;
const MAX_END_CORRECTIONS = 5;

/** The part of the pane state that scrolling needs. */
export type TranscriptHost = ChatScrollHost &
  TranscriptScrollHooks &
  Pick<ChatPageHost, "sessionKey">;

type TranscriptHistory =
  | { host: TranscriptHost; history?: undefined }
  | {
      host: ChatPageHost;
      /** Pages older messages in while the reader scrolls up. */
      history: Pick<TranscriptHistoryEdgeOptions, "older" | "presented"> | undefined;
    };

export type TranscriptOptions = AdapterOptions & {
  /** Identifies the pane. Scroll positions are kept per pane and session, also after a reload. */
  paneId: string;
  scroll: ChatScrollState;
  /** A search narrows the rows, so a scroll to the end does not mean that the end was read. */
  filtered?: () => boolean;
} & TranscriptHistory &
  Pick<
    TranscriptCallbacks,
    "geometryEventTarget" | "getComposerFloat" | "getComposerActivityLayout"
  >;

/** The virtualised transcript of one pane. It shows one session at a time. */
export interface Transcript extends Pick<
  ChatTranscript,
  | "scrollToEnd"
  | "scrollToOffset"
  | "revealMessage"
  | "cancelScroll"
  | "trackSearchTables"
  | "syncViewportGeometry"
> {
  /** Changes when the engine wants another render: rows, geometry or position. */
  readonly revision: Signal<number>;
  readonly renderedSessionKey: Signal<string | null>;
  /** The scrolling element, once the rows are inside one that is on the page. */
  readonly scrollElement: Signal<HTMLDivElement | null>;
  /** The first position is found and the rows are visible. */
  readonly positionSettled: Signal<boolean>;
  readonly history: TranscriptHistoryEdge | undefined;
  /** The engine itself, for the unchanged ui/src code that asks for it. */
  readonly controller: ChatTranscript;
  /** Gives the session to `render`. Another key than before replaces it and restores its scroll. */
  renderSession<T>(sessionKey: string, render: (session: ChatTranscriptSession) => T): T;
}

/**
 * Joins the unchanged virtualizer of ui/src with the follow state of a pane. The engine reports
 * reader movement to `scroll` and asks it whether it may follow the end; `followChatTranscript`
 * decides when new content scrolls and reaches the engine through the hooks set here.
 */
export function createTranscript(options: TranscriptOptions): Transcript {
  const injector = adapterInjector(createTranscript, options);
  const { host, scroll, paneId } = options;
  const revision = signal(0);

  const handleScroll = (event: Event) => {
    const root =
      event.currentTarget instanceof HTMLElement
        ? event.currentTarget
        : event.target instanceof HTMLElement
          ? event.target
          : null;
    if (root) {
      const viewport = readTranscriptViewport(root);
      const rendered = controller.renderedSessionKey;
      // Between two sessions the element still shows the previous one.
      if (rendered && areUiSessionKeysEquivalent(rendered, host.sessionKey)) {
        saveChatSessionScrollPosition(paneId, rendered, captureChatSessionScrollPosition(viewport));
      }
      history?.scrolled(viewport);
    }
    scroll.handleScroll(event);
  };

  const controller: ChatTranscript = createChatTranscript(() => paneId, {
    geometryEventTarget: options.geometryEventTarget,
    getComposerFloat: options.getComposerFloat,
    getComposerActivityLayout: options.getComposerActivityLayout,
    onViewportResize: () => scroll.resized(),
    deferInitialReveal: () => history?.evaluate(true),
    // Asked while rows are projected, which must not depend on it.
    canFollowEnd: () => untracked(() => scroll.canFollowEnd()),
    onReaderScroll: (towardEnd) => {
      stopSettling();
      scroll.readerTookOver(towardEnd);
    },
    onRequestEnd: () => scroll.scrollToLatest({ smooth: true }),
    onNativeScroll: handleScroll,
  });
  const history =
    options.history &&
    createTranscriptHistoryEdge({ ...options.history, host: options.host, injector }, controller);

  let settling: number | undefined;
  const stopSettling = () => {
    if (settling !== undefined) {
      cancelAnimationFrame(settling);
      settling = undefined;
    }
  };
  /**
   * A jump from a reading position moves the rows above once more after it arrived. The engine then
   * takes the few pixels that are missing for the reader's choice, and stops following the end.
   */
  const settleAtEnd = () => {
    stopSettling();
    let settled = 0;
    let corrections = 0;
    const check = () => {
      settling = undefined;
      const element = controller.scrollElement;
      if (!element || !untracked(() => scroll.canFollowEnd())) {
        return;
      }
      const { scrollHeight, clientHeight, scrollTop } = readTranscriptViewport(element);
      if (scrollHeight - clientHeight - scrollTop <= 1) {
        settled += 1;
      } else if (!controller.isProgrammaticScroll) {
        settled = 0;
        corrections += 1;
        controller.scrollToEnd({ source: "auto" });
      }
      if (settled < SETTLED_FRAMES && corrections < MAX_END_CORRECTIONS) {
        settling = requestAnimationFrame(check);
      }
    };
    settling = requestAnimationFrame(check);
  };
  const scrollToEnd: Transcript["scrollToEnd"] = (request) => {
    const accepted = controller.scrollToEnd(request);
    // A smooth scroll keeps following until it arrives.
    if (accepted && request?.source !== "auto" && request?.behavior !== "smooth") {
      settleAtEnd();
    }
    return accepted;
  };
  const cancelScroll = () => {
    stopSettling();
    controller.cancelScroll();
  };

  const stopRevisions = controller.subscribe(() => revision.update((value) => value + 1));
  const read = <T>(value: () => T) =>
    computed(() => {
      revision();
      return untracked(value);
    });
  const scrollElement = read(() => controller.scrollElement);

  const hooks: TranscriptScrollHooks = {
    chatIsProgrammaticScroll: () => controller.isProgrammaticScroll,
    chatIsMaintenanceScroll: () => controller.isMaintenanceScroll,
    chatIsTranscriptFiltered: () => untracked(() => options.filtered?.() ?? false),
    chatScrollElement: () => {
      // The signal tells a reactive caller about a later element; the engine has the current one.
      scrollElement();
      return controller.scrollElement;
    },
    chatScrollToEnd: scrollToEnd,
    chatCancelScroll: cancelScroll,
  };
  Object.assign(host, hooks);
  controller.start();

  let destroyed = false;
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    stopSettling();
    controller.dispose();
    stopRevisions();
    // Another transcript may have taken over the pane state.
    if (host.chatScrollElement === hooks.chatScrollElement) {
      for (const hook of Object.keys(hooks) as (keyof TranscriptScrollHooks)[]) {
        host[hook] = undefined;
      }
    }
  });

  return {
    revision: revision.asReadonly(),
    renderedSessionKey: read(() => controller.renderedSessionKey),
    scrollElement,
    positionSettled: read(() => controller.isPositionSettled),
    history,
    controller,
    renderSession(sessionKey, render) {
      if (destroyed) {
        throw new Error("The transcript is destroyed.");
      }
      return untracked(() =>
        runInInjectionContext(injector.get(Injector), () =>
          controller.renderSession(sessionKey, render),
        ),
      );
    },
    scrollToEnd,
    scrollToOffset(offset, onSettled) {
      stopSettling();
      return controller.scrollToOffset(offset, onSettled);
    },
    revealMessage(target) {
      stopSettling();
      return controller.revealMessage(target);
    },
    cancelScroll,
    trackSearchTables: (pans) => controller.trackSearchTables(pans),
    syncViewportGeometry: () => controller.syncViewportGeometry(),
  };
}
