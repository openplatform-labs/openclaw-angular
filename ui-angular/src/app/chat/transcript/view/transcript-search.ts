import {
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  untracked,
  type Signal,
} from "@angular/core";
import { revealInlineInScrollRegion, revealInScrollRegion } from "@ui/components/scroll-state.ts";
import {
  compileTranscriptSearch,
  type TranscriptSearchQuery,
} from "@ui/pages/chat/chat-transcript-query.ts";
import { SearchTablePans } from "@ui/pages/chat/components/chat-search-table-pans.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import type { TranscriptSearchState } from "@ui/pages/chat/components/chat-transcript-search-state.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import type { Transcript } from "../engine/transcript";
import type { TranscriptProps } from "../engine/transcript-props";

/** Frames to wait for the rows of the matches, and for rows that change their height. */
const REVEAL_FRAMES = 60;
const TABLE = ".markdown-table__viewport";

export type TranscriptSearchOptions = AdapterOptions & {
  transcript: Transcript;
  props: () => Pick<TranscriptProps, "paneId" | "historyPagination">;
  presented: () => boolean;
  /** The title that a session link shows instead of its address, so that a search finds it. */
  readSessionTitle?: (sessionKey: string, href: string) => string | undefined;
};

/** The open search of one transcript. Create it with the search view and destroy it with it. */
export interface TranscriptSearch {
  readonly query: Signal<string>;
  setQuery(value: string): void;
  close(): void;
  /** Focuses the field if the reader has just opened the search. */
  bindInput(input: HTMLInputElement): void;
  /** Closes the search on Escape, unless an input method uses the key. */
  keyDown(event: KeyboardEvent): void;
}

type Match = { rect: DOMRect; range: Range; clip: Element | null };

/**
 * Angular version of the logic in ui/src/pages/chat/components/chat-transcript-search-content.tsx.
 * It loads the markdown parser: import it lazily, when the search is opened.
 */
export function createTranscriptSearch(options: TranscriptSearchOptions): TranscriptSearch {
  const injector = adapterInjector(createTranscriptSearch, options);
  const { transcript } = options;
  const props = computed(options.props);
  const owner = computed(() => getTranscriptState(props().paneId).search);
  const snapshot = ownerSignal(
    owner,
    { read: (search) => search.snapshot, subscribe: (search, notify) => search.subscribe(notify) },
    { injector },
  );
  const tablePans = new SearchTablePans();
  let pendingReveal: (() => void) | undefined;
  let destroyed = false;
  const settled = (callback: () => void) => {
    if (!destroyed) {
      afterNextRender({ mixedReadWrite: callback }, { injector });
    }
  };
  const current = (search: TranscriptSearchState) => search.snapshot.query.trim();

  effect(
    (onCleanup) => {
      const search = owner();
      let reading = false;
      const resume = async () => {
        if (reading || !current(search)) {
          return;
        }
        reading = true;
        try {
          while (search.resumeEarlierHistory === resume && current(search)) {
            const page = untracked(props).historyPagination;
            if (
              !untracked(options.presented) ||
              !page?.connected ||
              page.error ||
              !(await page.onSearchEarlier?.())
            ) {
              break;
            }
            if (pendingReveal) {
              settled(pendingReveal);
            }
          }
        } finally {
          reading = false;
        }
      };
      search.resumeEarlierHistory = resume;
      untracked(() => void resume());
      onCleanup(() => {
        pendingReveal = undefined;
        if (search.resumeEarlierHistory === resume) {
          search.resumeEarlierHistory = undefined;
        }
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    pendingReveal = undefined;
  });

  /** The topmost match on screen. `waiting` until its rows are there and have their height. */
  const findMatch = (
    viewport: DOMRect,
    matcher: NonNullable<TranscriptSearchQuery["highlightMatcher"]>,
  ): { first: Match | undefined; waiting: boolean } => {
    let first: Match | undefined;
    let shown = false;
    let hidden = false;
    for (const bubble of transcript.controller.messageElements?.elements.values() ?? []) {
      const box = bubble.getBoundingClientRect();
      if (box.bottom <= viewport.top || box.top >= viewport.bottom) {
        continue;
      }
      shown = true;
      const match = matcher.firstMatch(bubble);
      if (match) {
        const rect = match.range.getBoundingClientRect();
        hidden ||= !rect.height;
        if (rect.height && (!first || rect.top < first.rect.top)) {
          first = { ...match, rect };
        }
      }
    }
    return { first, waiting: !shown || hidden };
  };

  /** Scrolls the tables and code around the match, and returns where the match is then. */
  const revealInside = ({ rect, range, clip }: Match): DOMRect => {
    let position = rect;
    let region = clip;
    while (region) {
      const before = region.scrollLeft;
      revealInlineInScrollRegion(region, range);
      if (region instanceof HTMLElement && region.scrollHeight > region.clientHeight) {
        revealInScrollRegion(region, range);
        position = range.getBoundingClientRect();
      }
      if (region.matches(TABLE)) {
        tablePans.preview(region, before);
      }
      region = region.parentElement?.closest(TABLE) ?? null;
    }
    return position;
  };

  /** Goes to the first match of a new query. It waits while older pages may still have one. */
  const revealFirstMatch = (search: TranscriptSearchState, query: string) => {
    const start = () => {
      if (
        pendingReveal !== start ||
        !transcript.controller.scrollElement ||
        current(search) !== query
      ) {
        return;
      }
      let frames = 0;
      const reveal = () => {
        const element = transcript.controller.scrollElement;
        const matcher = search.snapshot.highlightMatcher;
        if (destroyed || !element || !matcher || current(search) !== query) {
          return;
        }
        const viewport = element.getBoundingClientRect();
        const { first, waiting } = findMatch(viewport, matcher);
        if (waiting && ++frames < REVEAL_FRAMES) {
          requestAnimationFrame(reveal);
          return;
        }
        if (!first) {
          matcher.onNextMatch(start);
          return;
        }
        pendingReveal = undefined;
        const rect = revealInside(first);
        if (rect.top >= viewport.top && rect.bottom <= viewport.bottom) {
          return;
        }
        const height = element.scrollHeight;
        const centered =
          element.scrollTop + rect.top - viewport.top - (viewport.height - rect.height) / 2;
        transcript.scrollToOffset(centered, () => {
          if (++frames < REVEAL_FRAMES) {
            requestAnimationFrame(() => {
              if (element.scrollHeight !== height) {
                reveal();
              }
            });
          }
        });
      };
      transcript.scrollToOffset(0, () => requestAnimationFrame(reveal));
    };
    pendingReveal = start;
    settled(start);
  };

  const close = () => untracked(owner).close();
  return {
    query: computed(() => snapshot().query),
    setQuery(value) {
      const search = untracked(owner);
      const query = value.trim();
      const changed = query !== current(search);
      if (changed && query) {
        transcript.trackSearchTables(tablePans);
      }
      search.setQuery(compileTranscriptSearch(value, options.readSessionTitle));
      if (!query) {
        pendingReveal = undefined;
      } else if (changed) {
        void search.resumeEarlierHistory?.();
        revealFirstMatch(search, query);
      }
    },
    close,
    bindInput: (input) => untracked(owner).focusInput(input),
    keyDown(event) {
      // 229: Safari ends a composition before the key press that confirmed it.
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        event.keyCode === 229
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      close();
    },
  };
}
