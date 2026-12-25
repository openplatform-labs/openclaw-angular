import {
  afterNextRender,
  afterRenderEffect,
  computed,
  DestroyRef,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  defaultRangeExtractor,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type VirtualItem,
} from "@tanstack/virtual-core";

/** Estimate for a row that is not measured yet. */
const ROW_HEIGHT = 32;

export interface PickerRowPlace {
  /** For `data-index`, which `measureRow` needs. */
  readonly index: number;
  /** Pixels from the top of the list. */
  readonly top: number;
  /** The first heading stays at the top while the rest scrolls. */
  readonly sticky: boolean;
}

export interface PickerWindow {
  /** The rows that belong in the document now. */
  readonly places: Signal<ReadonlyMap<string, PickerRowPlace>>;
  readonly height: Signal<number>;
  /** Measures a row until the returned function is called. */
  measureRow(element: HTMLDivElement): () => void;
  /** Scrolls as little as needed to show a row. */
  reveal(key: string): void;
}

/**
 * Keeps only the rows of a long picker in the document that can be seen, with the rows that
 * the keyboard can reach directly.
 *
 * Port of ui/src/pages/chat/components/chat-model-picker-window.tsx. Create it in an injection
 * context.
 */
export function createPickerWindow(options: {
  readonly rows: () => readonly string[];
  readonly highlighted: () => string | undefined;
  readonly shortcuts: () => readonly string[];
  /** The scroll container. Undefined while the list is not on screen. */
  readonly viewport: () => HTMLDivElement | undefined;
}): PickerWindow {
  const mounted = new Set<HTMLDivElement>();
  const rows = computed(options.rows);
  const stickyHeading = computed(() => {
    const first = rows()[0];
    return first?.startsWith("heading:") ? first : undefined;
  });
  const measured = signal<{ readonly items: readonly VirtualItem[]; readonly height: number }>({
    items: [],
    height: 0,
  });
  const publish = () =>
    measured.set({ items: virtualizer.getVirtualItems(), height: virtualizer.getTotalSize() });
  const virtualizer = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    count: 0,
    getScrollElement: () => untracked(options.viewport) ?? null,
    estimateSize: () => ROW_HEIGHT,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    overscan: 5,
    useAnimationFrameWithResizeObserver: true,
    onChange: publish,
  });
  afterRenderEffect({
    read: () => {
      const current = rows();
      options.viewport();
      const pinned = new Set([...options.shortcuts(), options.highlighted(), stickyHeading()]);
      const pinnedIndexes = current.flatMap((key, index) => (pinned.has(key) ? [index] : []));
      untracked(() => {
        virtualizer.setOptions({
          ...virtualizer.options,
          count: current.length,
          getItemKey: (index) => current[index] ?? index,
          rangeExtractor: (range) =>
            [...new Set([...defaultRangeExtractor(range), ...pinnedIndexes])].toSorted(
              (left, right) => left - right,
            ),
        });
        virtualizer._willUpdate();
        for (const row of mounted) {
          virtualizer.measureElement(row);
        }
        publish();
      });
    },
  });
  let unmount: (() => void) | undefined;
  afterNextRender(() => {
    unmount = virtualizer._didMount();
  });
  inject(DestroyRef).onDestroy(() => unmount?.());

  return {
    places: computed(() => {
      const current = rows();
      const sticky = stickyHeading();
      return new Map(
        measured().items.flatMap((item) =>
          // The rows can change before the next measurement.
          current[item.index] === item.key
            ? [
                [
                  String(item.key),
                  { index: item.index, top: item.start, sticky: item.key === sticky },
                ] as const,
              ]
            : [],
        ),
      );
    }),
    height: computed(() => measured().height),
    measureRow(element) {
      mounted.add(element);
      virtualizer.measureElement(element);
      return () => {
        mounted.delete(element);
        virtualizer.measureElement(null);
      };
    },
    reveal: (key) =>
      untracked(() => {
        const index = rows().indexOf(key);
        if (index < 0) {
          return;
        }
        const row = virtualizer.measurementsCache[index];
        const top = virtualizer.scrollOffset ?? 0;
        const height = virtualizer.scrollRect?.height ?? 0;
        if (row && row.start >= top && row.end <= top + height) {
          return;
        }
        virtualizer.scrollToIndex(index, { align: "auto" });
        publish();
      }),
  };
}
