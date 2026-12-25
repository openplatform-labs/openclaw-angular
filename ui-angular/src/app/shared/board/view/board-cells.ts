import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { BOARD_GRID_COLUMNS } from "@ui/lib/board/grid-constants.ts";
import {
  BOARD_DOCUMENT_AUTO_MAX_ROWS,
  type BoardGridRect,
  boardWidgetGridItems,
  layout,
} from "@ui/lib/board/grid.ts";
import { isPluginPage } from "@ui/lib/board/plugin-page.ts";
import type { BoardTab, BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardPresentation, BoardViewProps } from "./board-presentation";
import { orderedWidgets } from "./board-tab-order";

/** One widget that is on the page, also while it is hidden or on its way out. */
export type BoardCell = {
  readonly key: string;
  /** The widget is still in the snapshot. If not, only an app that has to save its state stays. */
  readonly present: boolean;
  /** On the tab that is open. */
  readonly shown: boolean;
  readonly widget: BoardWidget;
  readonly layoutPreview: BoardWidget | undefined;
  readonly rect: BoardGridRect;
  readonly contentHeightPx: number | undefined;
  readonly fillsPage: boolean;
  readonly pageChrome: boolean;
  readonly dragging: boolean;
  readonly focusTabIndex: number;
  readonly positionInSet: number;
  readonly session: BoardGetParams;
  readonly sessionKey: string;
};

export type BoardLayout = {
  readonly cells: readonly BoardCell[];
  readonly activeTabId: string;
  /** How many widgets are on the open tab. */
  readonly count: number;
  readonly fullWidth: boolean;
  readonly page: boolean;
  readonly pluginPage: boolean;
};

export type BoardLayoutSource = {
  readonly props: BoardViewProps;
  readonly state: BoardPresentation;
  readonly tabs: readonly BoardTab[];
  readonly activeTab: BoardTab | undefined;
  readonly widgets: readonly BoardWidget[];
  readonly commandLayout: ReadonlyMap<string, BoardWidget> | undefined;
  readonly fitAutoContent: boolean;
  readonly mobileHost: boolean;
};

const FULL_PAGE_KINDS = new Set(["session:website", "browser:dashboard"]);

const sameRect = (left: BoardGridRect, right: BoardGridRect) =>
  left.x === right.x && left.y === right.y && left.w === right.w && left.h === right.h;

/**
 * Where every widget of the visited tabs is. A cell keeps its place in the list for as long as it
 * exists, because a frame that moves in the document loads its page again: the grid and
 * `aria-posinset` say where it is.
 *
 * Port of the `view` memo in ui/src/components/board/board-view.tsx.
 */
export function layoutBoard(
  source: BoardLayoutSource,
  previous: readonly BoardCell[],
): BoardLayout {
  const { activeTab, fitAutoContent, props, state, tabs } = source;
  const contentHeights = { get: (name: string) => state.contentHeights.get(name)?.height };
  const { pageWidgetName, session, snapshot } = props;
  const sessionKey = snapshot?.sessionKey;
  const keyOf = (name: string) =>
    JSON.stringify([session.agentId, session.sessionKey, sessionKey, name]);
  const before = new Map(previous.map((cell) => [cell.key, cell]));
  const activeTabId = activeTab?.tabId ?? props.activeTabId;
  const activeWidgets = activeTab ? orderedWidgets(source.widgets, activeTabId) : [];
  const activeNames = new Set(activeWidgets.map(({ name }) => name));
  const drawn = source.widgets.filter(
    (widget) => state.visitedTabs.has(widget.tabId) || before.has(keyOf(widget.name)),
  );
  const preview = state.gesture ? state.previewItems : state.drop?.items;

  const positions = new Map<string, number>();
  const rects = tabs.flatMap((tab) => {
    const items =
      (tab.tabId === activeTabId ? preview : undefined) ??
      boardWidgetGridItems(
        drawn.filter((widget) => widget.tabId === tab.tabId),
        contentHeights,
        fitAutoContent,
        pageWidgetName,
      );
    const placed = layout(items, fitAutoContent ? BOARD_DOCUMENT_AUTO_MAX_ROWS : undefined);
    placed.forEach(({ name }, index) => positions.set(name, index));
    return placed;
  });
  const activeRects = rects.filter(({ name }) => activeNames.has(name));

  const [only] = activeWidgets;
  const fullWidth = activeWidgets.length === 1 && only?.sizeW === BOARD_GRID_COLUMNS;
  const pluginPage =
    isPluginPage(activeWidgets) &&
    (Boolean(pageWidgetName) || (source.mobileHost && only?.heightMode !== "fixed"));
  const page =
    fullWidth &&
    (pluginPage || only?.name === pageWidgetName || FULL_PAGE_KINDS.has(only?.pluginKind ?? ""));
  const focusName = activeNames.has(state.focusName) ? state.focusName : activeRects[0]?.name;

  const widgets = new Map(snapshot?.widgets.map((widget) => [widget.name, widget]));
  const next = new Map<string, BoardCell>();
  for (const rect of rects) {
    const { name } = rect;
    const widget = widgets.get(name);
    if (!widget) {
      continue;
    }
    const key = keyOf(name);
    const known = before.get(key);
    const shown = activeNames.has(name);
    next.set(key, {
      key,
      present: true,
      shown,
      widget,
      layoutPreview: source.commandLayout?.get(name),
      rect: known && sameRect(known.rect, rect) ? known.rect : rect,
      contentHeightPx: state.drop?.resized === name ? undefined : contentHeights.get(name),
      fillsPage: pluginPage && shown,
      pageChrome: name === pageWidgetName,
      dragging: name === state.gesture?.name,
      focusTabIndex: name === focusName ? 0 : -1,
      positionInSet: (positions.get(name) ?? 0) + 1,
      session,
      sessionKey: sessionKey ?? "",
    });
  }
  const kept = previous.flatMap((cell) => {
    const current = next.get(cell.key);
    if (current) {
      next.delete(cell.key);
      return [current];
    }
    return cell.widget.contentKind === "mcp-app"
      ? [{ ...cell, present: false, shown: false }]
      : [];
  });
  return {
    cells: [...kept, ...next.values()],
    activeTabId,
    count: activeRects.length,
    fullWidth,
    page,
    pluginPage,
  };
}
