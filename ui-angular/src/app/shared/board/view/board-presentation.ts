import type { BoardGetParams } from "@openclaw/gateway-protocol";
import type { BoardGridItem } from "@ui/lib/board/grid.ts";
import type { BoardSnapshot, BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardViewCallbacks, BoardWidgetFrameUrl } from "@ui/lib/board/view-types.ts";
import { orderedBoardTabs, resolveBoardTab } from "./board-tab-order";

export type BoardViewProps = {
  readonly session: BoardGetParams;
  /** Undefined until the board is loaded. */
  readonly snapshot: BoardSnapshot | undefined;
  readonly activeTabId: string;
  readonly widgetFrameUrl: BoardWidgetFrameUrl | undefined;
  readonly callbacks: BoardViewCallbacks | undefined;
  /** The board is on screen. */
  readonly active: boolean;
  /** The widgets may ask the gateway for what they were granted. */
  readonly bridgeEnabled: boolean;
  readonly canMutate: boolean;
  readonly canGrant: boolean;
  /** A widget may become as high as its page. */
  readonly fitAutoContent: boolean;
  /** The one widget that fills the whole board, without its bar. */
  readonly pageWidgetName: string;
};

export type BoardPointerGesture = {
  readonly mode: "move" | "resize";
  readonly name: string;
  readonly originClientX: number;
  readonly originClientY: number;
  readonly originW: number;
  readonly originH: number;
  readonly pointerId: number;
  readonly items: readonly BoardGridItem[];
};

export type BoardReportPlacement = Pick<BoardWidget, "tabId" | "position">;
export type BoardCommandGeometry = Partial<
  Pick<BoardWidget, "position" | "sizeW" | "sizeH" | "heightMode">
>;
type ContentHeight = { readonly height: number; readonly revision: number };

/** What the board shows beyond the last snapshot of the gateway. */
export type BoardPresentation = {
  /** Their widgets stay, so that a page in a frame does not load again with every visit. */
  readonly visitedTabs: ReadonlySet<string>;
  readonly gesture: BoardPointerGesture | null;
  readonly previewItems: readonly BoardGridItem[];
  readonly hoverTabId: string;
  /** Where a widget was dropped, until the gateway has answered. */
  readonly drop: { readonly items: readonly BoardGridItem[]; readonly resized?: string } | null;
  /** The change that the gateway works on. A new board forgets it. */
  readonly mutation: object | null;
  readonly mutationFailed: boolean;
  /** Changes of a menu or a key, until the gateway has answered. */
  readonly commandGeometry: ReadonlyMap<string, BoardCommandGeometry> | null;
  /** Reports that moved to another tab, until the next snapshot. */
  readonly reportPlacements: ReadonlyMap<string, BoardReportPlacement> | null;
  readonly contentHeights: ReadonlyMap<string, ContentHeight>;
  readonly focusName: string;
  readonly initialLoading: boolean;
  readonly announcement: string;
  readonly announcementRevision: number;
};

const INITIAL: BoardPresentation = {
  visitedTabs: new Set(),
  gesture: null,
  previewItems: [],
  hoverTabId: "",
  drop: null,
  mutation: null,
  mutationFailed: false,
  commandGeometry: null,
  reportPlacements: null,
  contentHeights: new Map(),
  focusName: "",
  initialLoading: true,
  announcement: "",
  announcementRevision: 0,
};

export const withoutGesture = (state: BoardPresentation): BoardPresentation => ({
  ...state,
  gesture: null,
  hoverTabId: "",
  drop: null,
});

export const boardOwner = ({ session, snapshot }: BoardViewProps): string =>
  JSON.stringify([session.agentId, session.sessionKey, snapshot?.sessionKey]);

/**
 * What stays of the presentation after new inputs. Port of `sync` in
 * ui/src/components/board/board-view-state.ts.
 */
export function nextPresentation(
  props: BoardViewProps,
  previous: { readonly source: BoardViewProps; readonly value: BoardPresentation } | undefined,
): BoardPresentation {
  const before = previous?.source;
  const ownerChanged = !before || boardOwner(before) !== boardOwner(props);
  const snapshotChanged = before?.snapshot !== props.snapshot;
  const tabChanged = before?.activeTabId !== props.activeTabId;
  const pageChanged = before?.pageWidgetName !== props.pageWidgetName;
  let state = previous?.value ?? INITIAL;

  if (ownerChanged || snapshotChanged || pageChanged || before.active !== props.active) {
    state = { ...state, commandGeometry: null, reportPlacements: null };
  } else if (tabChanged) {
    state = { ...state, commandGeometry: null };
  }
  if (ownerChanged) {
    state = {
      ...state,
      initialLoading: true,
      visitedTabs: INITIAL.visitedTabs,
      contentHeights: INITIAL.contentHeights,
      mutation: null,
    };
  }
  if (ownerChanged || before.snapshot?.revision !== props.snapshot?.revision) {
    state = { ...state, mutationFailed: false };
  }
  if (snapshotChanged) {
    const widgets = new Map(props.snapshot?.widgets.map((widget) => [widget.name, widget]));
    const tabIds = new Set(props.snapshot?.tabs.map((tab) => tab.tabId));
    state = {
      ...state,
      visitedTabs: new Set([...state.visitedTabs].filter((tabId) => tabIds.has(tabId))),
      contentHeights: new Map(
        [...state.contentHeights].filter(([name, { revision }]) => {
          const widget = widgets.get(name);
          return widget?.contentKind === "html" && widget.revision === revision;
        }),
      ),
    };
  }
  if (ownerChanged || tabChanged) {
    state = { ...state, focusName: "" };
  }
  if (
    (state.gesture || state.drop) &&
    (ownerChanged || snapshotChanged || tabChanged || pageChanged || !props.active)
  ) {
    state = withoutGesture(state);
  }
  const active = resolveBoardTab(orderedBoardTabs(props.snapshot?.tabs ?? []), props.activeTabId);
  if (active && !state.visitedTabs.has(active.tabId)) {
    state = { ...state, visitedTabs: new Set(state.visitedTabs).add(active.tabId) };
  }
  return state;
}
