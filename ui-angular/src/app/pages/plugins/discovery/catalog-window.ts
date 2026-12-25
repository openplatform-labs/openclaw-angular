import {
  afterNextRender,
  afterRenderEffect,
  computed,
  DestroyRef,
  DOCUMENT,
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
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { observeDocumentRootAttributes } from "@ui/lib/reactive/document-root-attributes.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { createResizeObserver, observeResize } from "../../../core/adapters/observers";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

/** Longer lists are drawn in parts. */
export const WINDOWED_FROM = 60;
/** Drawn before the grid has been measured. */
const FIRST_ITEMS = 24;
/** Estimate for a row that is not measured yet. */
const ROW_HEIGHT = 64;

export type CatalogWindowItem<T> = {
  readonly item: T;
  /** Counted from 1, among all items. */
  readonly position: number;
  /** Null while the items flow in the grid. */
  readonly place: {
    readonly top: string;
    readonly start: string;
    readonly width: string;
    readonly height: string;
  } | null;
};

export type CatalogWindow<T> = {
  readonly items: Signal<readonly CatalogWindowItem<T>[]>;
  readonly windowed: Signal<boolean>;
  /** The height of the grid while it is windowed. */
  readonly height: Signal<number>;
  /** Call it when the focus enters an item, so that Tab always finds a neighbour. */
  focusItem(id: string): void;
  /**
   * Measures an item by `content`, the only child of its card, until the returned function is
   * called. The card itself is as high as its row.
   */
  measure(id: string, content: HTMLElement): () => void;
};

type Measured = {
  readonly rows: readonly VirtualItem[];
  readonly height: number;
  readonly columns: number;
  readonly gap: { readonly row: number; readonly column: number };
  readonly margin: number;
  /** False without the scroll container of the page: then everything is drawn. */
  readonly available: boolean;
};

const px = (value: string) => Number.parseFloat(value) || 0;

/**
 * Draws the rows of a long grid that are near the visible part of `.content`. The number of columns
 * comes from the grid itself. The rows around the focus, the first and the last one always stay.
 */
export function createCatalogWindow<T extends { readonly id: string }>(
  source: () => readonly T[],
  elements: {
    grid: () => HTMLElement;
    /** Its size changes when something above the grid does. */
    around: () => HTMLElement | null;
  },
  options?: AdapterOptions,
): CatalogWindow<T> {
  const injector = adapterInjector(createCatalogWindow, options);
  const document = injector.get(DOCUMENT);
  const all = computed(source);
  const indexes = computed(
    () => new Map<VirtualItem["key"], number>(all().map((item, index) => [item.id, index])),
  );
  const focused = signal<string | undefined>(undefined);
  const measured = signal<Measured>(
    { rows: [], height: 0, columns: 4, gap: { row: 0, column: 0 }, margin: 0, available: true },
    {
      equal: (left, right) =>
        left.height === right.height &&
        left.columns === right.columns &&
        left.gap.row === right.gap.row &&
        left.gap.column === right.gap.column &&
        left.margin === right.margin &&
        left.available === right.available &&
        left.rows.length === right.rows.length &&
        left.rows.every((row, index) => {
          const other = right.rows[index];
          return row.index === other?.index && row.start === other.start && row.size === other.size;
        }),
    },
  );
  const windowed = computed(() => all().length > WINDOWED_FROM && measured().available);

  const mounted = new Map<string, { content: HTMLElement; height: number }>();
  const layoutKey = {};
  const rowSizeKey = {};
  let scroller: HTMLElement | null = null;
  let columns = 4;
  let columnGap = 0;
  let inset = 0;
  let sizing = false;
  let keys: { items: readonly T[]; columns: number } | undefined;
  let pinned: readonly number[] = [];
  let lastFocus: Element | null | undefined;
  let syncOffset: (() => void) | undefined;

  const virtualizer = new Virtualizer<HTMLElement, HTMLElement>({
    count: 0,
    enabled: false,
    getScrollElement: () => scroller,
    initialOffset: () => scroller?.scrollTop ?? 0,
    estimateSize: () => ROW_HEIGHT,
    observeElementRect,
    observeElementOffset: (instance, publishOffset) => {
      const element = instance.scrollElement;
      const release = observeElementOffset(instance, publishOffset);
      syncOffset = () => {
        if (element && element.scrollTop !== instance.scrollOffset) {
          publishOffset(element.scrollTop, true);
        }
      };
      return () => {
        syncOffset = undefined;
        release?.();
      };
    },
    scrollToFn: elementScroll,
    overscan: 1,
    onChange: () => publish(),
  });

  function publish(): void {
    if (!sizing) {
      measured.set({
        rows: virtualizer.getVirtualItems(),
        height: virtualizer.getTotalSize(),
        columns,
        gap: { row: virtualizer.options.gap, column: columnGap },
        margin: virtualizer.options.scrollMargin,
        available: scroller !== null,
      });
    }
  }

  /** Moving the focus can scroll the page before its scroll event arrives. */
  function syncFocusedOffset(): void {
    if (document.activeElement !== lastFocus) {
      lastFocus = document.activeElement;
      syncOffset?.();
    }
  }

  function pinRows(count: number): void {
    const wanted = new Set([0, count - 1]);
    const index = indexes().get(focused() ?? "");
    if (index !== undefined) {
      const row = Math.floor(index / columns);
      for (const near of [row - 1, row, row + 1]) {
        if (near >= 0 && near < count) {
          wanted.add(near);
        }
      }
    }
    const next = [...wanted];
    if (next.length === pinned.length && next.every((row, at) => row === pinned[at])) {
      return;
    }
    pinned = next;
    virtualizer.setOptions({
      ...virtualizer.options,
      rangeExtractor: (range) =>
        [...new Set([...defaultRangeExtractor(range), ...next])].toSorted((a, b) => a - b),
    });
  }

  function rowHeights(columnCount: number, cardInset: number): Map<number, number> {
    const heights = new Map<number, number>();
    for (const [id, { height }] of mounted) {
      const index = indexes().get(id);
      if (index !== undefined && height > 0) {
        const row = Math.floor(index / columnCount);
        heights.set(row, Math.max(heights.get(row) ?? 0, height + cardInset));
      }
    }
    return heights;
  }

  function resizeRows(heights: ReadonlyMap<number, number>): void {
    sizing = true;
    try {
      // A reader at the end of the page stays there when rows turn out higher.
      if (
        scroller &&
        scroller.scrollTop > 0 &&
        Math.abs(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) <= 1
      ) {
        syncOffset?.();
        virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => true;
      }
      for (const [index, height] of heights) {
        const offset = virtualizer.scrollOffset;
        virtualizer.resizeItem(index, height);
        if (virtualizer.scrollOffset !== offset) {
          virtualizer.getTotalSize();
        }
      }
    } finally {
      virtualizer.shouldAdjustScrollPositionOnItemSizeChange = undefined;
      sizing = false;
    }
    publish();
  }

  /** Reads the layout. The returned function applies it. */
  function readLayout(): (() => void) | undefined {
    const grid = elements.grid();
    if (!grid.isConnected) {
      return undefined;
    }
    if (!windowed()) {
      return () => {
        cancelLayout(rowSizeKey);
        virtualizer.setOptions({ ...virtualizer.options, enabled: false });
        virtualizer._willUpdate();
      };
    }
    const items = all();
    const viewport = grid.closest<HTMLElement>(".content");
    const style = getComputedStyle(grid);
    const columnCount = style.gridTemplateColumns.split(" ").length;
    const gap = { row: px(style.rowGap), column: px(style.columnGap) };
    const margin = viewport
      ? grid.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop
      : 0;
    const card = mounted.values().next().value?.content.parentElement;
    const cardStyle = card ? getComputedStyle(card) : null;
    const cardInset = cardStyle
      ? px(cardStyle.paddingTop) +
        px(cardStyle.paddingBottom) +
        px(cardStyle.borderTopWidth) +
        px(cardStyle.borderBottomWidth)
      : 0;
    for (const entry of mounted.values()) {
      entry.height ||= entry.content.getBoundingClientRect().height;
    }
    const heights = rowHeights(columnCount, cardInset);
    const count = Math.ceil(items.length / columnCount);
    return () => {
      scroller = viewport;
      const getItemKey =
        keys?.items === items && keys.columns === columnCount
          ? virtualizer.options.getItemKey
          : (row: number) => items[row * columnCount]?.id ?? row;
      keys = { items, columns: columnCount };
      for (const key of virtualizer.itemSizeCache.keys()) {
        if (!indexes().has(key)) {
          virtualizer.itemSizeCache.delete(key);
        }
      }
      if (columns !== columnCount) {
        virtualizer.measure();
      }
      columns = columnCount;
      columnGap = gap.column;
      inset = cardInset;
      virtualizer.setOptions({
        ...virtualizer.options,
        count,
        getItemKey,
        enabled: viewport !== null,
        gap: gap.row,
        scrollMargin: margin,
      });
      pinRows(count);
      syncFocusedOffset();
      virtualizer._willUpdate();
      resizeRows(heights);
    };
  }

  const schedule = () => scheduleLayout(layoutKey, () => untracked(readLayout));

  // Another list is measured at once, so that the grid is never empty for a frame.
  afterRenderEffect(
    {
      read: () => {
        all();
        windowed();
        untracked(() => readLayout()?.());
      },
    },
    { injector },
  );
  createResizeObserver(
    () => {
      const grid = elements.grid();
      return windowed()
        ? [grid, elements.around(), grid.closest(".content")].filter((element) => element !== null)
        : [];
    },
    schedule,
    { injector },
  );
  const destroyRef = injector.get(DestroyRef);
  untracked(() =>
    afterNextRender(
      () => {
        const stops = [
          virtualizer._didMount(),
          observeFontLoading(document.fonts, schedule),
          observeDocumentRootAttributes(
            document,
            ["class", "style", "data-theme", "data-theme-id", "data-theme-mode"],
            schedule,
          ),
        ];
        destroyRef.onDestroy(() => {
          cancelLayout(layoutKey);
          cancelLayout(rowSizeKey);
          for (const stop of stops) {
            stop();
          }
        });
      },
      { injector },
    ),
  );

  const items = computed((): CatalogWindowItem<T>[] => {
    const entries = all();
    if (!windowed()) {
      return entries.map((item, index) => ({ item, position: index + 1, place: null }));
    }
    const { rows, columns: columnCount, gap, margin } = measured();
    const focusedIndex = indexes().get(focused() ?? "");
    const focusedRow =
      focusedIndex === undefined ? undefined : Math.floor(focusedIndex / columnCount);
    if (rows.length === 0) {
      const end = focusedRow === undefined ? 0 : (focusedRow + 2) * columnCount;
      return entries
        .slice(0, Math.max(FIRST_ITEMS, end))
        .map((item, index) => ({ item, position: index + 1, place: null }));
    }
    const tracks = new Map<number, VirtualItem | undefined>(rows.map((row) => [row.index, row]));
    if (focusedRow !== undefined) {
      const count = Math.ceil(entries.length / columnCount);
      for (const row of [focusedRow - 1, focusedRow, focusedRow + 1]) {
        if (row >= 0 && row < count && !tracks.has(row)) {
          tracks.set(row, undefined);
        }
      }
    }
    return [...tracks]
      .toSorted(([left], [right]) => left - right)
      .flatMap(([row, track]) =>
        entries.slice(row * columnCount, (row + 1) * columnCount).map((item, column) => ({
          item,
          position: row * columnCount + column + 1,
          place: {
            top: `${(track?.start ?? row * (ROW_HEIGHT + gap.row)) - margin}px`,
            start: `calc(${column} * (100% + ${gap.column}px) / ${columnCount})`,
            width: `calc((100% - ${columnCount - 1} * ${gap.column}px) / ${columnCount})`,
            height: `${track?.size ?? ROW_HEIGHT}px`,
          },
        })),
      );
  });

  return {
    items,
    windowed,
    height: computed(() => {
      const { columns: columnCount, height } = measured();
      return height || Math.ceil(all().length / columnCount) * ROW_HEIGHT;
    }),
    focusItem(id): void {
      focused.set(id);
      if (untracked(windowed)) {
        untracked(() => pinRows(virtualizer.options.count));
        syncFocusedOffset();
        publish();
      }
    },
    measure(id, content): () => void {
      const entry = { content, height: 0 };
      mounted.set(id, entry);
      const release = observeResize([content], ([change]) => {
        const height = change?.borderBoxSize[0]?.blockSize ?? change?.contentRect.height ?? 0;
        if (height === entry.height) {
          return;
        }
        entry.height = height;
        if (untracked(windowed)) {
          scheduleLayout(rowSizeKey, () => () => {
            syncFocusedOffset();
            untracked(() => resizeRows(rowHeights(columns, inset)));
          });
        }
      });
      return () => {
        release();
        if (mounted.get(id) === entry) {
          mounted.delete(id);
        }
      };
    },
  };
}
