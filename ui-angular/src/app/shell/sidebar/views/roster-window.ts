import { afterNextRender, computed, DestroyRef, inject, signal } from "@angular/core";
import {
  defaultRangeExtractor,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
  type VirtualItem,
} from "@tanstack/virtual-core";
import { createLayoutMeasurement } from "../sessions/layout-measurement";
import type { SidebarScroll } from "../session-data/sidebar-scroll";

const ROW_HEIGHT = 46;

/**
 * Draws only the agents near the screen, those next to the focus and the open one. All of its rows
 * have one height. Replaces ui/src/components/sidebar-roster-window.tsx. Call it in an injection
 * context.
 */
export function createRosterWindow<T extends { id: string }>(options: {
  rows: () => readonly T[];
  activeId: () => string | undefined;
  scroll: () => Pick<SidebarScroll, "content" | "element">;
  list: () => HTMLElement | undefined;
}) {
  const { rows, activeId, scroll, list } = options;
  const destroyRef = inject(DestroyRef);
  const focusedId = signal<string | undefined>(undefined);
  const view = signal<{ items: readonly VirtualItem[]; margin: number }>({ items: [], margin: 0 });
  const viewport = () => scroll().element();

  const virtualizer = new Virtualizer<HTMLElement, HTMLElement>({
    count: 0,
    getScrollElement: () => viewport() ?? null,
    estimateSize: () => ROW_HEIGHT,
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    overscan: 2,
    onChange: publish,
  });
  function publish(): void {
    view.set({ items: virtualizer.getVirtualItems(), margin: virtualizer.options.scrollMargin });
  }

  afterNextRender(() => destroyRef.onDestroy(virtualizer._didMount()));
  createLayoutMeasurement(
    () => ({ rows: rows(), active: activeId(), focused: focusedId() }),
    (next) => {
      const scroller = viewport();
      const element = list();
      if (!scroller || !element) {
        return;
      }
      const focused = next.rows.findIndex((row) => row.id === next.focused);
      const kept = next.rows.flatMap((row, index) =>
        row.id === next.active || (focused >= 0 && Math.abs(index - focused) <= 1) ? [index] : [],
      );
      virtualizer.setOptions({
        ...virtualizer.options,
        count: next.rows.length,
        getItemKey: (index) => next.rows[index]?.id ?? index,
        scrollMargin:
          element.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top +
          scroller.scrollTop,
        rangeExtractor: (range) =>
          [...new Set([...defaultRangeExtractor(range), ...kept])].toSorted((a, b) => a - b),
      });
      virtualizer._willUpdate();
      publish();
    },
    { targets: () => [list(), viewport(), scroll().content()], sync: true },
  );

  const tops = computed(() => {
    const { items, margin } = view();
    return new Map(items.map((item) => [item.key, `${item.start - margin}px`]));
  });
  return {
    /** The rows to draw, each with its distance from the top of the list. */
    rows: computed(() =>
      rows().flatMap((row) => {
        const top = tops().get(row.id);
        return top === undefined ? [] : { row, top };
      }),
    ),
    height: computed(() => `${rows().length * ROW_HEIGHT}px`),
    /** Call it when a row gets the focus, so that Tab finds its neighbours. */
    focus: (id: string) => focusedId.set(id),
  };
}
