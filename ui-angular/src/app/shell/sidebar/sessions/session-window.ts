import {
  afterRenderEffect,
  computed,
  effect,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  visibleSessionChildren,
  type SidebarRecentSession,
} from "@ui/components/app-sidebar-session-types.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { createLayoutMeasurement } from "./layout-measurement";
import { publication, type SessionListHost, type SessionListOwner } from "./session-list-host";

const ROW = 32;
const ROW_WITH_PREVIEW = 44;
const SHOW_MORE = 28;
const OVERSCAN = 2;

type WindowInput = {
  row: SidebarRecentSession;
  height: number;
  signature: string;
  retained: boolean;
};
type WindowItem = { row: SidebarRecentSession; index: number; top: number; height: number };
type GeometrySignature = [boolean] | [boolean, GeometrySignature[], string[]];

/** What a windowed list tells its rows. */
export type SessionWindowRows = {
  /** Measures the row until the returned function is called. */
  mountRow(key: string, element: HTMLElement): () => void;
  /** Room of the rows left out before this one. */
  spaceBefore(key: string): string;
  /** Call it when a row gets the focus, so that Tab finds its neighbours. */
  focus(key: string): void;
};

export type SidebarSessionWindow = SessionWindowRows & {
  readonly rows: Signal<readonly SidebarRecentSession[]>;
  readonly trailingSpace: Signal<string>;
};

/**
 * Draws only the rows near the screen, and those that must stay: the open session, the focused
 * and selected ones, one that is dragged and one with an open menu. Rows differ in height, so each
 * is measured once it was on screen. Before `scroll` has its elements no row shows, except those of
 * a saved sidebar. Replaces ui/src/components/sidebar-session-window.tsx.
 */
export function createSidebarSessionWindow(
  rows: () => readonly SidebarRecentSession[],
  host: () => SessionListHost,
  options: { enabled: () => boolean; list: () => HTMLElement | undefined },
): SidebarSessionWindow {
  const { enabled, list } = options;
  const scroll = computed(() => host().scroll);
  const rowFloor = linkedSignal(() => scroll().rowFloor());
  const focusedKey = signal<string | undefined>(undefined);
  const view = signal<{ items: WindowItem[]; height: number } | undefined>(undefined, {
    equal: (a, b) =>
      a === b || (a?.height === b?.height && sameWindow(a?.items ?? [], b?.items ?? [])),
  });

  const retained = (
    owner: SessionListOwner,
    row: SidebarRecentSession,
    focused: string | undefined,
    highlighted: string | null,
  ): boolean =>
    row.key === highlighted ||
    row.key === focused ||
    owner.selectedSessionKeys.has(row.key) ||
    owner.sessionOrganizer.draggingSessionKey === row.key ||
    owner.sidebarMenus.sessionMenu?.session.key === row.key ||
    row.children.some((child) => retained(owner, child, focused, highlighted));

  const describe = (
    owner: SessionListOwner,
    row: SidebarRecentSession,
  ): { height: number; signature: GeometrySignature } => {
    // A channel has its name in a second line, with or without previews.
    const preview = Boolean(
      row.channelPresentation ||
      (owner.sessionsShowPreview && (row.snapshotSubtitle?.subtitle || row.lastMessagePreview)),
    );
    const ownHeight = Math.max(preview ? ROW_WITH_PREVIEW : ROW, rowFloor());
    if (!owner.isSessionChildrenExpanded(row)) {
      return { height: ownHeight, signature: [preview] };
    }
    const children = visibleSessionChildren({
      route: () => owner.sidebarRouteSelection(),
      session: row,
      fullyShown: owner.isSessionChildrenFullyShown(row.key),
    }).map((child) => describe(owner, child));
    const errors = (row.childLoadParentKeys ?? [row.key]).map(
      (key) => owner.sessionData.childSessionErrorsByParent.get(key) ?? "",
    );
    return {
      height:
        ownHeight +
        children.reduce((height, child) => height + child.height, 0) +
        (children.length < row.children.length ? SHOW_MORE : 0),
      signature: [preview, children.map((child) => child.signature), errors],
    };
  };

  const inputs = computed(
    (): readonly WindowInput[] => {
      publication(host())();
      const { owner } = host();
      const { highlightedKey } = host().routeSelection();
      const source = enabled() ? rows() : [];
      const focused = focusedKey();
      const focusedIndex = source.findIndex((row) => row.key === focused);
      return source.map((row, index) => {
        const { height, signature } = describe(owner, row);
        return {
          row,
          height,
          signature: JSON.stringify(signature),
          retained:
            retained(owner, row, focused, highlightedKey) ||
            (focusedIndex >= 0 && Math.abs(index - focusedIndex) <= 1),
        };
      });
    },
    {
      equal: sameItems<WindowInput>("row", "height", "signature", "retained"),
    },
  );

  keepFocusWhileRowsMove(rows, list);

  const measured = new Map<string, { signature: string; height: number }>();
  const mounted = signal<ReadonlyMap<string, HTMLElement>>(new Map());
  let current: readonly WindowInput[] = [];
  let positions: WindowItem[] = [];
  let totalHeight = 0;
  let viewportHeight = 0;
  let margin = 0;
  let layout = "";
  let restored = false;
  let restoreAnchor: ReturnType<SessionListHost["scroll"]["readAnchor"]>;

  const anchorAt = (top: number) =>
    top < 0 || top >= totalHeight ? undefined : positions.findLast((item) => item.top <= top);
  const windowAt = (offset: number) => {
    const top = offset - margin;
    const first = positions.findIndex((item) => item.top + item.height > top);
    const beyond = positions.findIndex((item) => item.top >= top + viewportHeight);
    const { owner } = host();
    const { highlightedKey } = owner.sidebarRouteSelection();
    const start = first < 0 ? positions.length : Math.max(0, first - OVERSCAN);
    const end =
      beyond < 0
        ? positions.length
        : beyond === 0
          ? 0
          : Math.min(positions.length, beyond + OVERSCAN);
    return positions.filter(
      (item, index) =>
        (index >= start && index < end) ||
        current[index]?.retained ||
        retained(owner, item.row, focusedKey(), highlightedKey),
    );
  };
  const publish = () => {
    const scroller = scroll().element();
    if (scroller) {
      view.set({ items: windowAt(scroller.scrollTop), height: totalHeight });
    }
  };
  const rebuild = () => {
    const scroller = scroll().element();
    const anchor = scroller && anchorAt(scroller.scrollTop - margin);
    const offset = anchor ? scroller.scrollTop - margin - anchor.top : 0;
    let top = 0;
    positions = current.map((input, index) => {
      const known = measured.get(input.row.key);
      const height = known?.signature === input.signature ? known.height : input.height;
      const item = { row: input.row, index, top, height };
      top += height;
      return item;
    });
    totalHeight = top;
    const next = anchor && positions.find((item) => item.row.key === anchor.row.key);
    if (scroller && next && next.top !== anchor?.top) {
      scroller.scrollTop = margin + next.top + offset;
    }
    publish();
  };

  const scheduleMeasurement = createLayoutMeasurement(
    () => ({ items: inputs(), rowFloor: rowFloor() }),
    (request) => {
      const scroller = scroll().element();
      const element = list();
      if (!scroller || !element) {
        return undefined;
      }
      const style = getComputedStyle(scroller);
      const nextRowFloor =
        Number.parseFloat(style.getPropertyValue("--sidebar-session-row-floor")) || ROW;
      const nextLayout = [
        scroller.clientWidth,
        style.getPropertyValue("--control-ui-text-scale"),
        style.getPropertyValue("--sidebar-session-row-floor"),
        style.getPropertyValue("--sidebar-session-link-padding-block"),
      ].join(":");
      const nextHeight = scroller.clientHeight;
      const nextMargin =
        element.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top +
        scroller.scrollTop;
      return () => {
        scroll().captureRowFloor(nextRowFloor);
        if (request.rowFloor !== nextRowFloor) {
          rowFloor.set(nextRowFloor);
          return;
        }
        if (layout !== nextLayout) {
          for (const key of measured.keys()) {
            if (!mounted().has(key)) {
              measured.delete(key);
            }
          }
        }
        layout = nextLayout;
        viewportHeight = nextHeight;
        margin = nextMargin;
        current = request.items;
        const keys = new Set(current.map((item) => item.row.key));
        for (const key of measured.keys()) {
          if (!keys.has(key)) {
            measured.delete(key);
          }
        }
        rebuild();
        if (!restored && current.length) {
          const restoredItem =
            restoreAnchor && positions.find((item) => item.row.key === restoreAnchor?.key);
          if (restoredItem) {
            scroller.scrollTop = margin + restoredItem.top + (restoreAnchor?.offset ?? 0);
          }
          restored = true;
          publish();
        }
      };
    },
    { targets: () => [list(), scroll().element(), scroll().content()] },
  );

  createResizeObserver(
    () => [...mounted().values()],
    (entries) => {
      let changed = false;
      for (const entry of entries) {
        const key = entry.target.getAttribute("data-session-window-key");
        const input = current.find((item) => item.row.key === key);
        if (!input || !key) {
          continue;
        }
        const height = entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height;
        const previous = measured.get(key);
        if (height > 0 && (previous?.signature !== input.signature || previous.height !== height)) {
          measured.set(key, { signature: input.signature, height });
          changed = true;
        }
      }
      if (changed) {
        scheduleMeasurement();
      }
    },
  );

  effect((onCleanup) => {
    const source = scroll();
    restoreAnchor = source.readAnchor();
    onCleanup(
      source.subscribeScroll(() => {
        const scroller = source.element();
        if (!scroller) {
          return;
        }
        untracked(publish);
        const top = scroller.scrollTop - margin;
        const anchor = anchorAt(top);
        if (anchor) {
          source.captureAnchor({ key: anchor.row.key, offset: top - anchor.top });
        }
      }),
    );
    onCleanup(
      source.registerWindow(() =>
        untracked(() => {
          const shown = inputs();
          if (shown.length === 0) {
            return [];
          }
          return view() && current === shown ? windowAt(0).map((item) => item.row.key) : undefined;
        }),
      ),
    );
  });

  const items = computed(() => {
    const ready = view();
    if (ready && (ready.height > 0 || inputs().length === 0)) {
      return new Map(ready.items.map((item) => [item.row.key, item]));
    }
    const keys = new Set(host().owner.sidebarSnapshot?.windowKeys);
    let top = 0;
    return new Map(
      inputs().flatMap((input, index) => {
        const item = { row: input.row, index, top, height: input.height };
        top += input.height;
        return keys.has(input.row.key) ? [[input.row.key, item] as const] : [];
      }),
    );
  });
  const spacing = computed(() => {
    const visible = items();
    const before = new Map<string, number>();
    let gap = 0;
    for (const input of inputs()) {
      if (visible.has(input.row.key)) {
        if (gap) {
          before.set(input.row.key, gap);
        }
        gap = 0;
      } else {
        const known = measured.get(input.row.key);
        gap += known?.signature === input.signature ? known.height : input.height;
      }
    }
    return { before, trailing: gap };
  });

  return {
    rows: computed(() => rows().filter((row) => items().has(row.key)), {
      equal: (a, b) => a.length === b.length && a.every((row, index) => row === b[index]),
    }),
    trailingSpace: computed(() => `${spacing().trailing}px`),
    spaceBefore: (key) => `${spacing().before.get(key) ?? 0}px`,
    focus: (key) => focusedKey.set(key),
    mountRow(key, element) {
      mounted.update((rows) => new Map(rows).set(key, element));
      return () =>
        mounted.update((rows) => {
          if (rows.get(key) !== element) {
            return rows;
          }
          const next = new Map(rows);
          next.delete(key);
          return next;
        });
    },
  };
}

function sameItems<T extends object>(...keys: (keyof T)[]) {
  return (previous: readonly T[], next: readonly T[]): boolean =>
    previous.length === next.length &&
    previous.every((item, index) => {
      const other = next[index];
      return other !== undefined && keys.every((key) => item[key] === other[key]);
    });
}

const sameWindow = sameItems<WindowItem>("row", "top", "height", "index");

/** A focused element loses the focus when the list moves it to another place in the document. */
function keepFocusWhileRowsMove(
  rows: () => readonly SidebarRecentSession[],
  list: () => HTMLElement | undefined,
): void {
  let active: HTMLElement | null = null;
  effect(() => {
    rows();
    const element = untracked(list);
    const focused = element?.ownerDocument.activeElement;
    active = focused instanceof HTMLElement && element?.contains(focused) ? focused : null;
  });
  afterRenderEffect(() => {
    rows();
    const element = untracked(list);
    const { ownerDocument } = active ?? {};
    if (
      active?.isConnected &&
      element?.contains(active) &&
      ownerDocument?.activeElement === ownerDocument?.body
    ) {
      active.focus({ preventScroll: true });
    }
    active = null;
  });
}
