import {
  afterNextRender,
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
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import type { DashboardGalleryFilters } from "@ui/pages/dashboards/gallery-filters.ts";
import { dashboardTrackLayout } from "@ui/pages/dashboards/gallery-layout.ts";
import type {
  DashboardReturnEntry,
  DashboardReturnRequest,
} from "@ui/pages/dashboards/gallery-return.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";
import { createLayoutMeasurement } from "../../shell/sidebar/sessions/layout-measurement";
import type { DashboardGroup, DashboardRow, GalleryHandlers } from "./gallery-data";

/** Longer galleries are drawn in parts. */
const WINDOWED_FROM = 60;
/** Drawn before the first measurement. */
const FIRST_ROWS = 12;
/** Estimates for what is not measured yet, in px. */
const HEIGHT = { heading: 30, list: 64, grid: 320 };

type Metrics = { readonly columns: number; readonly gap: number; readonly groupGap: number };
type View = {
  readonly tracks: readonly VirtualItem[];
  readonly measurements: readonly VirtualItem[];
  readonly height: number;
  /** False without the scroll container of the page: then everything is drawn. */
  readonly available: boolean;
};

/** What dashboardTrackLayout returns. Its own type comes from a .tsx file, which has none here. */
type GalleryLayout = {
  readonly tracks: readonly {
    readonly groupIndex: number;
    /** Null for a heading. */
    readonly rowOffset: number | null;
    readonly gap: number;
  }[];
  readonly indexes: ReadonlyMap<string, { track: number; column: number; position: number }>;
  readonly groups: readonly (DashboardGroup & {
    readonly start: number;
    readonly bodyStart: number;
    readonly end: number;
    readonly groupIndex: number;
  })[];
  readonly getItemKey: (index: number) => string;
};

/** A group with the rows of it that are drawn. */
export type VisibleGroup = {
  readonly key: string;
  readonly group: DashboardGroup;
  readonly rows: readonly DashboardRow[];
  readonly place: {
    readonly top: string;
    readonly paddingTop: string;
    readonly height: string;
  } | null;
  readonly bodyStart: number;
};

export type SlotPlace = {
  readonly top: string;
  readonly start: string;
  readonly width: string;
  readonly height: string;
};

export type GalleryWindow = {
  readonly groups: Signal<readonly VisibleGroup[]>;
  readonly rowCount: Signal<number>;
  /** Null while the groups flow below each other. */
  readonly height: Signal<number | null>;
  /** Counted from 1, among the rows of all groups. */
  position(key: string): number;
  place(key: string, bodyStart: number): SlotPlace | null;
  /** Call it when the focus enters a row, so that Tab always finds a neighbour. */
  focusRow(key: string): void;
  focusLeft(event: FocusEvent): void;
};

const px = (value: string) => Number.parseFloat(value) || 0;

/** The elements that the gallery consists of now. */
function readElements(gallery: HTMLElement) {
  const grids: HTMLElement[] = [];
  const headings = new Map<string, HTMLElement>();
  const content = new Map<string, HTMLElement>();
  for (const section of gallery.querySelectorAll<HTMLElement>("[data-dashboard-group]")) {
    const heading = section.querySelector<HTMLElement>(".dashboards-group__heading");
    if (heading) {
      headings.set(section.dataset["dashboardGroup"] ?? "", heading);
    }
    grids.push(...section.querySelectorAll<HTMLElement>(":scope > [role='list']"));
  }
  for (const entry of gallery.querySelectorAll<HTMLElement>("[data-dashboard-session]")) {
    if (entry.firstElementChild instanceof HTMLElement) {
      content.set(entry.dataset["dashboardSession"] ?? "", entry.firstElementChild);
    }
  }
  return { grids, headings, content };
}

/**
 * Draws the rows of a long gallery that are near the visible part of `.content`, with the first and
 * the last one and those around the focus. It also brings back the scroll position and the focus
 * when a person comes back from a dashboard. Port of DashboardGrid in ui/src/pages/dashboards/view.tsx.
 */
export function createGalleryWindow(
  source: {
    readonly groups: () => DashboardGroup[];
    readonly view: () => DashboardGalleryFilters["view"];
    readonly returnEntry: () => DashboardReturnRequest | undefined;
    readonly handlers: () => GalleryHandlers;
    readonly gallery: () => HTMLElement;
  },
  options?: AdapterOptions,
): GalleryWindow {
  const injector = adapterInjector(createGalleryWindow, options);
  const document = injector.get(DOCUMENT);
  let scroller: HTMLElement | null = null;
  let alignedReturn: DashboardReturnEntry | undefined;
  let restoredLink: HTMLAnchorElement | undefined;

  const focused = signal<string | undefined>(undefined);
  const metrics = signal<Metrics>({ columns: 3, gap: 16, groupGap: 24 });
  const view = signal<View>({ tracks: [], measurements: [], height: 0, available: true });
  const rowCount = computed(() =>
    source.groups().reduce((count, group) => count + group.rows.length, 0),
  );
  const windowed = computed(() => rowCount() > WINDOWED_FROM && view().available);
  const layout = computed((): GalleryLayout =>
    dashboardTrackLayout(source.groups(), source.view(), metrics()),
  );
  const positioned = computed(() => windowed() && view().measurements.length > 0);

  const pinned = computed(() => {
    const { indexes, tracks, groups } = layout();
    const result = new Set<number>([groups[0]?.bodyStart ?? 0, tracks.length - 1]);
    const returnTrack = indexes.get(source.returnEntry()?.key ?? "")?.track;
    if (returnTrack !== undefined) {
      result.add(returnTrack);
    }
    const track = indexes.get(focused() ?? "")?.track;
    if (track !== undefined) {
      result.add(track);
      for (const step of [-1, 1]) {
        const adjacent = track + step;
        const neighbor = tracks[adjacent]?.rowOffset === null ? adjacent + step : adjacent;
        if (tracks[neighbor]) {
          result.add(neighbor);
        }
      }
    }
    return result;
  });

  const virtualizer = new Virtualizer<HTMLElement, HTMLElement>({
    count: 0,
    enabled: false,
    getScrollElement: () => scroller,
    estimateSize: (index) =>
      untracked(() => {
        const track = layout().tracks[index];
        const height = track?.rowOffset === null ? HEIGHT.heading : HEIGHT[source.view()];
        return height + (track?.gap ?? 0);
      }),
    observeElementRect,
    observeElementOffset,
    scrollToFn: elementScroll,
    overscan: 2,
    onChange: () => publish(),
  });

  function publish(): void {
    const next: View = {
      tracks: virtualizer.getVirtualItems(),
      measurements: virtualizer.measurementsCache,
      height: virtualizer.getTotalSize(),
      available: scroller !== null,
    };
    view.update((previous) =>
      previous.height === next.height &&
      previous.measurements === next.measurements &&
      previous.available === next.available &&
      previous.tracks.length === next.tracks.length &&
      previous.tracks.every((track, at) => {
        const other = next.tracks[at];
        return (
          track.index === other?.index && track.start === other.start && track.size === other.size
        );
      })
        ? previous
        : next,
    );
  }

  /** Takes the scroll position and the focus back to `restore`, or says why not. */
  function finishReturn(
    restore: DashboardReturnRequest | undefined,
    target: { link: HTMLAnchorElement; top: number } | undefined,
    known: boolean,
  ): void {
    const complete = source.handlers().onReturnComplete;
    if (restore === null) {
      if (restoredLink && document.activeElement === restoredLink) {
        restoredLink.blur();
      }
      complete?.(null, "restored");
      return;
    }
    if (!restore) {
      return;
    }
    if (!target || !scroller || !target.link.isConnected) {
      if (!known) {
        complete?.(restore, "unavailable");
      }
      return;
    }
    const active = document.activeElement;
    const carriedFocus = active === restoredLink ? restoredLink : undefined;
    // The outlet gives the focus to the main region when a page opens. Nobody chose that place.
    const unclaimed = active === document.body || active === scroller;
    const canRestore = unclaimed || active === target.link || carriedFocus !== undefined;
    if (canRestore) {
      if (Math.abs(scroller.scrollTop - target.top) > 1) {
        alignedReturn = undefined;
        scroller.scrollTop = target.top;
        measure();
        return;
      }
      if (alignedReturn !== restore) {
        alignedReturn = restore;
        measure();
        return;
      }
      if (restore.focus && active !== target.link) {
        target.link.focus({ preventScroll: true });
        if (document.activeElement === target.link) {
          restoredLink = target.link;
        }
      } else if (!restore.focus) {
        carriedFocus?.blur();
      }
    }
    complete?.(restore, canRestore ? "restored" : "blocked");
  }

  /** Reads the layout. The returned function applies it. */
  function readLayout(): (() => void) | undefined {
    const gallery = source.gallery();
    const { grids, headings, content } = readElements(gallery);
    const [firstGrid] = grids;
    if (!firstGrid) {
      return undefined;
    }
    const viewport = gallery.closest<HTMLElement>(".content");
    const { indexes, tracks, groups, getItemKey } = layout();
    const mode = source.view();
    const style = getComputedStyle(firstGrid);
    const read: Metrics = {
      columns:
        mode === "list" ? 1 : style.gridTemplateColumns.split(" ").filter(Boolean).length || 3,
      gap: px(style.rowGap),
      groupGap: px(style.getPropertyValue("--space-6")) || 24,
    };
    const current = metrics();
    if (
      read.columns !== current.columns ||
      read.gap !== current.gap ||
      read.groupGap !== current.groupGap
    ) {
      return () => metrics.set(read);
    }
    const viewportTop = viewport?.getBoundingClientRect().top ?? 0;
    const scrollMargin = viewport
      ? gallery.getBoundingClientRect().top - viewportTop + viewport.scrollTop
      : 0;

    const restore = source.returnEntry();
    const link = restore ? content.get(restore.key) : undefined;
    const returnTarget =
      viewport && restore && link instanceof HTMLAnchorElement && (!windowed() || positioned())
        ? {
            link,
            top: Math.max(
              0,
              Math.min(
                viewport.scrollTop + link.getBoundingClientRect().top - viewportTop - restore.top,
                viewport.scrollHeight - viewport.clientHeight,
              ),
            ),
          }
        : undefined;

    const heights = new Map<number, number>();
    for (const group of groups) {
      const heading = headings.get(group.key);
      if (heading) {
        const { marginTop, marginBottom } = getComputedStyle(heading);
        heights.set(
          group.start,
          heading.getBoundingClientRect().height +
            px(marginTop) +
            px(marginBottom) +
            (tracks[group.start]?.gap ?? 0),
        );
      }
    }
    for (const [key, element] of content) {
      const track = indexes.get(key)?.track;
      if (track !== undefined) {
        const border = mode === "grid" ? 2 : 0;
        const height = element.getBoundingClientRect().height + border + (tracks[track]?.gap ?? 0);
        heights.set(track, Math.max(heights.get(track) ?? 0, height));
      }
    }
    const enabled = windowed() && viewport !== null;
    const stay = pinned();
    return () => {
      scroller = viewport;
      virtualizer.setOptions({
        ...virtualizer.options,
        count: tracks.length,
        enabled,
        getItemKey,
        gap: 0,
        scrollMargin,
        rangeExtractor: (range) =>
          [...new Set([...defaultRangeExtractor(range), ...stay])].toSorted((a, b) => a - b),
      });
      virtualizer._willUpdate();
      for (const [index, height] of heights) {
        if (height > 0) {
          virtualizer.resizeItem(index, height);
        }
      }
      publish();
      finishReturn(restore, returnTarget, restore ? indexes.has(restore.key) : true);
    };
  }

  const selected = computed(() =>
    [...new Set([...view().tracks.map((track) => track.index), ...pinned()])].toSorted(
      (a, b) => a - b,
    ),
  );
  /** The rows of each group that are drawn, by the index of the group. */
  const drawn = computed(() => {
    const { groups, tracks } = layout();
    const rows = new Map<number, DashboardRow[]>();
    if (!windowed()) {
      return new Map(groups.map((group) => [group.groupIndex, group.rows]));
    }
    if (view().tracks.length === 0) {
      let remaining = FIRST_ROWS;
      for (const group of groups) {
        const first = group.rows.slice(0, remaining);
        rows.set(group.groupIndex, first);
        remaining -= first.length;
        if (remaining === 0) {
          break;
        }
      }
      return rows;
    }
    for (const index of selected()) {
      const track = tracks[index];
      const group = track && groups[track.groupIndex];
      if (!track || !group) {
        continue;
      }
      let list = rows.get(track.groupIndex);
      if (!list) {
        list = [];
        rows.set(track.groupIndex, list);
      }
      if (track.rowOffset !== null) {
        list.push(...group.rows.slice(track.rowOffset, track.rowOffset + metrics().columns));
      }
    }
    return rows;
  });

  const groups = computed((): VisibleGroup[] => {
    const all = layout().groups;
    const { measurements } = view();
    const margin = virtualizer.options.scrollMargin;
    return [...drawn()].flatMap(([index, rows]) => {
      const group = all[index];
      if (!group) {
        return [];
      }
      const start = measurements[group.start];
      const first = measurements[group.bodyStart];
      const last = measurements[group.end];
      return [
        {
          key: group.key,
          group,
          rows,
          bodyStart: group.bodyStart,
          place:
            positioned() && start && first && last
              ? {
                  top: `${start.start - margin}px`,
                  paddingTop: `${group.label && index > 0 ? metrics().groupGap : 0}px`,
                  height: `${last.end - first.start}px`,
                }
              : null,
        },
      ];
    });
  });

  const measure = createLayoutMeasurement(
    () => [
      layout(),
      source.view(),
      pinned(),
      windowed(),
      positioned(),
      metrics(),
      source.returnEntry(),
      drawn(),
    ],
    readLayout,
    {
      targets: () => {
        const gallery = source.gallery();
        const { grids, headings, content } = readElements(gallery);
        return [
          gallery,
          scroller ?? undefined,
          ...grids,
          ...headings.values(),
          ...content.values(),
        ];
      },
      injector,
    },
  );

  const destroyRef = injector.get(DestroyRef);
  untracked(() =>
    afterNextRender(
      () => {
        const stops = [
          virtualizer._didMount(),
          observeFontLoading(document.fonts, () => measure()),
        ];
        destroyRef.onDestroy(() => stops.forEach((stop) => stop()));
      },
      { injector },
    ),
  );

  return {
    groups,
    rowCount,
    height: computed(() => (positioned() ? view().height : null)),
    position: (key) => (layout().indexes.get(key)?.position ?? 0) + 1,
    place: (key, bodyStart) => {
      const { indexes, tracks } = layout();
      const index = indexes.get(key);
      const { measurements } = view();
      const track = index && measurements[index.track];
      const first = measurements[bodyStart];
      if (!positioned() || !track || !first) {
        return null;
      }
      const { columns, gap } = metrics();
      return {
        top: `${track.start - first.start}px`,
        start: `calc(${index.column} * (100% + ${gap}px) / ${columns})`,
        width: `calc((100% - ${(columns - 1) * gap}px) / ${columns})`,
        height: `${track.size - (tracks[index.track]?.gap ?? 0)}px`,
      };
    },
    focusRow: (key) => focused.set(key),
    focusLeft: (event) => {
      if (!restoredLink || event.target !== restoredLink) {
        return;
      }
      // Leaving the browser tab does not end the restored focus. Going elsewhere does.
      if (
        event.relatedTarget !== null ||
        document.hasFocus() ||
        document.activeElement !== restoredLink ||
        !restoredLink.isConnected
      ) {
        restoredLink = undefined;
      }
    },
  };
}
