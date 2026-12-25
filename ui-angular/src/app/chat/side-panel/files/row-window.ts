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
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

/** Estimate for a row that is not measured yet. */
const ROW_HEIGHT = 28;
const WINDOWED_FROM = 100;

export type WindowRow = { readonly key: string; readonly directory: boolean };

export type RowWindowElements = {
  /** The element whose children are the rows. */
  list: () => HTMLElement | null | undefined;
  /** The scroll container. Several lists can share it. */
  viewport: () => HTMLElement | null | undefined;
  /** The content of the scroll container. A change of its size moves the lists below. */
  content: () => HTMLElement | null | undefined;
};

export type WindowedRow<Row> = {
  readonly row: Row;
  /** For `data-index`, which `measureRow` needs. */
  readonly index: number;
  /** The offset in the list. Null when all rows are present and flow normally. */
  readonly top: number | null;
  /** For `aria-posinset` and `aria-setsize`, because the other rows are not in the document. */
  readonly position: number | null;
  readonly setSize: number | null;
};

export type RowWindow<Row> = {
  readonly rows: Signal<readonly WindowedRow<Row>[]>;
  /** The height of the list. Null when all rows are present. */
  readonly height: Signal<number | null>;
  /** Call it when a row gets the focus, so that Tab always finds a neighbour. */
  focusRow(key: string): void;
  /** Keeps a row in the document while it does something. */
  holdRow(key: string): () => void;
  /** Measures a row until the returned function is called. */
  measureRow(element: HTMLDivElement): () => void;
};

/**
 * Shows a part of a long list of files. A list with folders is always complete, because an open
 * folder has a size of its own.
 */
export function createRowWindow<Row extends WindowRow>(
  source: {
    rows: () => readonly Row[];
    selectedKey: () => string | undefined;
    /** False while the list is hidden: a hidden list has no size. */
    active: () => boolean;
  },
  elements: RowWindowElements,
  options?: AdapterOptions,
): RowWindow<Row> {
  const injector = adapterInjector(createRowWindow, options);
  const document = injector.get(DOCUMENT);
  const mounted = new Set<HTMLDivElement>();
  const focusedKey = signal<string | null>(null);
  const held = signal<ReadonlyMap<string, number>>(new Map());
  const measured = signal<{ items: readonly VirtualItem[]; height: number; margin: number } | null>(
    null,
  );
  const rows = computed(source.rows);
  const active = computed(source.active);
  const windowed = computed(
    () => rows().length >= WINDOWED_FROM && rows().every((row) => !row.directory),
  );
  const indexes = computed(() => new Map(rows().map((row, index) => [row.key, index])));
  const selectedKey = computed(source.selectedKey);

  const pinned = computed(() => {
    const byKey = indexes();
    const indexOf = (key: string | null | undefined) => (key ? byKey.get(key) : undefined);
    const focused = indexOf(focusedKey());
    const candidates = [
      0,
      rows().length - 1,
      indexOf(selectedKey()),
      ...[...held().keys()].map(indexOf),
      ...(focused === undefined ? [] : [focused - 1, focused, focused + 1]),
    ];
    return candidates.filter(
      (index): index is number => index !== undefined && index >= 0 && index < rows().length,
    );
  });

  const publish = () => {
    if (!untracked(active) || !untracked(windowed)) {
      return;
    }
    const items = virtualizer.getVirtualItems();
    if (items.length) {
      measured.set({
        items,
        height: virtualizer.getTotalSize(),
        margin: virtualizer.options.scrollMargin,
      });
    }
  };
  const virtualizer = new Virtualizer<HTMLElement, HTMLDivElement>({
    count: 0,
    enabled: false,
    getScrollElement: () => untracked(elements.viewport) ?? null,
    initialOffset: () => untracked(elements.viewport)?.scrollTop ?? 0,
    estimateSize: () => ROW_HEIGHT,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    overscan: 4,
    useAnimationFrameWithResizeObserver: true,
    onChange: publish,
  });

  const layoutKey = {};
  const updateLayout = () => {
    const list = elements.list();
    const viewport = elements.viewport();
    if (!list?.isConnected) {
      return;
    }
    if (!active() || !viewport) {
      // Keeps the sizes of a hidden list for its return.
      virtualizer.setOptions({ ...virtualizer.options, useCachedMeasurements: true });
      return;
    }
    const current = rows();
    const byKey = indexes();
    const isWindowed = windowed();
    const kept = pinned();
    for (const key of virtualizer.itemSizeCache.keys()) {
      if (!byKey.has(String(key))) {
        virtualizer.itemSizeCache.delete(key);
      }
    }
    virtualizer.setOptions({
      ...virtualizer.options,
      count: current.length,
      enabled: isWindowed,
      useCachedMeasurements: false,
      getItemKey: (index) => current[index]?.key ?? index,
      scrollMargin:
        list.getBoundingClientRect().top -
        viewport.getBoundingClientRect().top +
        viewport.scrollTop,
      rangeExtractor: (range) =>
        [...new Set([...defaultRangeExtractor(range), ...kept])].toSorted((a, b) => a - b),
    });
    virtualizer._willUpdate();
    if (isWindowed) {
      for (const row of mounted) {
        virtualizer.measureElement(row);
      }
    }
    publish();
  };
  const scheduleUpdate = () =>
    scheduleLayout(layoutKey, () => {
      untracked(updateLayout);
    });

  // Another list, selection or focus is measured at once, so a row never disappears for a frame.
  afterRenderEffect({ read: updateLayout }, { injector });
  createResizeObserver(
    () =>
      [elements.list(), elements.viewport(), elements.content()].filter(
        (element) => element != null,
      ),
    scheduleUpdate,
    { injector },
  );
  let unmount: (() => void) | undefined;
  untracked(() =>
    afterNextRender(
      () => {
        unmount = virtualizer._didMount();
      },
      { injector },
    ),
  );
  const stopFonts = observeFontLoading(document.fonts, scheduleUpdate);
  injector.get(DestroyRef).onDestroy(() => {
    cancelLayout(layoutKey);
    stopFonts();
    unmount?.();
  });

  const offsets = computed(
    () => new Map(measured()?.items.map((item) => [String(item.key), item.start])),
  );
  return {
    rows: computed(() => {
      const all = rows();
      if (!windowed()) {
        return all.map((row, index) => ({ row, index, top: null, position: null, setSize: null }));
      }
      const byKey = indexes();
      const shown = new Set(pinned());
      for (const key of offsets().keys()) {
        const index = byKey.get(key);
        if (index !== undefined) {
          shown.add(index);
        }
      }
      return [...shown]
        .toSorted((a, b) => a - b)
        .flatMap((index) => {
          const row = all[index];
          if (!row) {
            return [];
          }
          const start = offsets().get(row.key);
          return {
            row,
            index,
            top: start === undefined ? index * ROW_HEIGHT : start - (measured()?.margin ?? 0),
            position: index + 1,
            setSize: all.length,
          };
        });
    }),
    height: computed(() =>
      windowed() ? (measured()?.height ?? rows().length * ROW_HEIGHT) : null,
    ),
    focusRow: (key) => focusedKey.set(key),
    holdRow(key) {
      const change = (difference: 1 | -1) =>
        held.update((keys) => {
          const next = new Map(keys);
          const count = (next.get(key) ?? 0) + difference;
          if (count > 0) {
            next.set(key, count);
          } else {
            next.delete(key);
          }
          return next;
        });
      change(1);
      let isHeld = true;
      return () => {
        if (isHeld) {
          isHeld = false;
          change(-1);
        }
      };
    },
    measureRow(element) {
      mounted.add(element);
      if (untracked(windowed)) {
        virtualizer.measureElement(element);
      }
      return () => {
        mounted.delete(element);
        virtualizer.measureElement(null);
      };
    },
  };
}
