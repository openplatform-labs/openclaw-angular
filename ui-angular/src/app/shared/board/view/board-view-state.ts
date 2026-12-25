import {
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  type Signal,
  untracked,
} from "@angular/core";
import type { BoardWidgetCellCallbacks } from "@ui/components/board/board-widget-cell-options.ts";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { BOARD_GRID_COLUMNS } from "@ui/lib/board/grid-constants.ts";
import {
  BOARD_DOCUMENT_AUTO_MAX_ROWS,
  BOARD_GRID_GAP,
  BOARD_GRID_ROW_HEIGHT,
  type BoardGridItem,
  boardChromeRowPx,
  boardWidgetGridItems,
  effectiveBoardWidgetRows,
  nudge,
  previewDrag,
  resize,
} from "@ui/lib/board/grid.ts";
import { isPluginPage } from "@ui/lib/board/plugin-page.ts";
import type { BoardOp, BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { BoardWidgetCell } from "../cell/board-widget-cell";
import {
  type BoardCommandGeometry,
  type BoardPointerGesture,
  type BoardPresentation,
  type BoardReportPlacement,
  type BoardViewProps,
  nextPresentation,
  withoutGesture,
} from "./board-presentation";
import { orderedBoardTabs, orderedWidgets, resolveBoardTab } from "./board-tab-order";

registerEnglishCatalog(registerBoardDocumentEnglish);

type CommandPreview =
  | { readonly geometry: ReadonlyMap<string, BoardCommandGeometry> }
  | { readonly report: BoardReportPlacement & Pick<BoardWidget, "name"> };

type PointerPreview = { readonly items: readonly BoardGridItem[]; readonly hoverTabId: string };

export type BoardViewState = ReturnType<typeof createBoardViewState>;

/**
 * Moving and resizing by pointer, key and menu. The board shows the result at once, asks the
 * gateway for one change at a time, and goes back when the gateway refuses it.
 *
 * Port of createBoardViewState in ui/src/components/board/board-view-state.ts.
 */
export function createBoardViewState(options: {
  readonly host: HTMLElement;
  readonly props: Signal<BoardViewProps>;
  readonly grid: () => HTMLElement | undefined;
  /** The cells that are drawn. */
  readonly cells: () => readonly BoardWidgetCell[];
  /** Tracks what the size of the bars depends on. */
  readonly trackChrome: () => void;
}) {
  const { host, props, grid, cells, trackChrome } = options;
  const presentation = linkedSignal<BoardViewProps, BoardPresentation>({
    source: props,
    computation: nextPresentation,
  });
  const { update } = presentation;
  const patch = (change: Partial<BoardPresentation>) =>
    presentation.update((state) => ({ ...state, ...change }));

  const tabs = computed(() => orderedBoardTabs(props().snapshot?.tabs ?? []));
  const activeTab = computed(() => resolveBoardTab(tabs(), props().activeTabId));
  const edits = computed(
    () => {
      const { commandGeometry, reportPlacements } = presentation();
      return { commandGeometry, reportPlacements };
    },
    { equal: sameEdits },
  );
  const commandLayout = computed(() => {
    const { commandGeometry, reportPlacements } = edits();
    if (!commandGeometry && !reportPlacements) {
      return undefined;
    }
    const edited = new Map<string, BoardWidget>();
    for (const widget of props().snapshot?.widgets ?? []) {
      const placement = reportPlacements?.get(widget.name);
      const geometry = commandGeometry?.get(widget.name);
      if (placement || geometry) {
        edited.set(widget.name, { ...widget, ...placement, ...geometry });
      }
    }
    return edited;
  });
  /** The widgets with the changes that the gateway has not confirmed yet. */
  const layoutWidgets = computed((): readonly BoardWidget[] => {
    const widgets = props().snapshot?.widgets ?? [];
    const edited = commandLayout();
    return edited ? widgets.map((widget) => edited.get(widget.name) ?? widget) : widgets;
  });
  const contentHeights = {
    get: (name: string) => presentation().contentHeights.get(name)?.height,
  };
  const fitAutoContent = () => {
    trackChrome();
    return props().fitAutoContent || boardChromeRowPx() > 0;
  };

  function announce(announcement: string): void {
    update((state) => ({
      ...state,
      announcement,
      announcementRevision: state.announcementRevision + 1,
    }));
  }

  // --------------------------------------------------------------------------------------- Changes

  async function applyOps(
    ops: BoardOp[],
    announcement: string,
    preview?: CommandPreview,
  ): Promise<void> {
    const { callbacks } = props();
    if (!callbacks) {
      return;
    }
    const before = presentation();
    if (before.mutation) {
      throw new Error(t("board.actionInProgress"));
    }
    const mutation = {};
    const report = preview && "report" in preview ? preview.report : undefined;
    const reportPlacements = report
      ? new Map(before.reportPlacements).set(report.name, {
          tabId: report.tabId,
          position: report.position,
        })
      : before.reportPlacements;
    patch({
      mutation,
      mutationFailed: false,
      commandGeometry: preview && "geometry" in preview ? preview.geometry : null,
      reportPlacements,
    });
    let accepted = false;
    try {
      await callbacks.applyOps(ops);
      accepted = true;
    } finally {
      // Another board has another change, or none.
      if (presentation().mutation === mutation) {
        update((state) => ({
          ...state,
          mutation: null,
          mutationFailed: !accepted,
          commandGeometry: null,
          drop: null,
          reportPlacements:
            !accepted && report && state.reportPlacements === reportPlacements
              ? before.reportPlacements
              : state.reportPlacements,
        }));
        announce(accepted ? announcement : t("board.actionFailed"));
      }
    }
  }

  function nextPosition(tabId: string): number {
    const positions = layoutWidgets()
      .filter((widget) => widget.tabId === tabId)
      .map((widget) => widget.position);
    return Math.max(-1, ...positions) + 1;
  }

  function moveWidget(
    widget: BoardWidget,
    position: number,
    tabId?: string,
    preview?: CommandPreview,
  ): Promise<void> {
    return applyOps(
      [
        {
          kind: "widget_move",
          name: widget.name,
          position,
          ...(tabId === undefined ? {} : { tabId }),
        },
      ],
      t("board.announcement.moved", { title: widget.title || widget.name }),
      preview,
    );
  }

  function resizeWidget(
    widget: BoardWidget,
    size: Required<Pick<BoardWidget, "sizeW" | "sizeH">> & { heightMode: "fixed" | "auto" },
    fromMenu: boolean,
  ): Promise<void> {
    return applyOps(
      [{ kind: "widget_resize", name: widget.name, ...size }],
      t("board.announcement.resized", { title: widget.title || widget.name }),
      fromMenu ? { geometry: new Map([[widget.name, size]]) } : undefined,
    );
  }

  const activeWidgets = (widget: BoardWidget) =>
    orderedWidgets(layoutWidgets(), activeTab()?.tabId ?? widget.tabId);

  const cellCallbacks: BoardWidgetCellCallbacks = {
    presentationReady: reconcileInitialPresentation,
    appViewGeneration: () => props().callbacks?.appViewGeneration ?? 0,
    grant: async (name, decision) => {
      const { callbacks, snapshot } = props();
      if (!callbacks) {
        return;
      }
      await callbacks.grant(name, decision);
      if (snapshot?.sessionKey === props().snapshot?.sessionKey) {
        announce(
          t(decision === "granted" ? "board.announcement.granted" : "board.announcement.rejected"),
        );
      }
    },
    movePointerDown: (widget, event) => beginGesture("move", widget, event),
    resizePointerDown: (widget, event) => beginGesture("resize", widget, event),
    moveToTab: (widget, tabId) => {
      const { snapshot } = props();
      const position = nextPosition(tabId);
      // Only a report can be shown on the other tab before the gateway has moved it: everything
      // else has a page or an app that would start twice.
      const isPlainReport =
        widget.contentKind === "plugin" &&
        widget.pluginKind === "session:report" &&
        Boolean(widget.instanceId) &&
        !widget.frameUrl &&
        !widget.viewTicket &&
        !widget.viewGeneration &&
        !widget.sandboxUrl;
      const canPreview =
        isPlainReport &&
        tabId !== activeTab()?.tabId &&
        snapshot?.widgets.includes(widget) === true &&
        snapshot.tabs.some((tab) => tab.tabId === tabId);
      return moveWidget(
        widget,
        position,
        tabId,
        canPreview ? { report: { name: widget.name, tabId, position } } : undefined,
      );
    },
    resizeTo: (widget, sizeW, sizeH, source) =>
      resizeWidget(
        widget,
        {
          sizeW,
          sizeH,
          heightMode:
            source === "preset" && isPluginPage([{ ...widget, sizeW }]) ? "auto" : "fixed",
        },
        source === "preset",
      ),
    setHeightMode: async (widget, heightMode) => {
      const sizeH =
        heightMode === "fixed"
          ? effectiveBoardWidgetRows(
              widget,
              contentHeights.get(widget.name),
              widget.name === props().pageWidgetName ? 0 : boardChromeRowPx(),
            )
          : widget.sizeH;
      await resizeWidget(widget, { sizeW: widget.sizeW, sizeH, heightMode }, true);
    },
    reportContentHeight: (name, height) => {
      const widget = props().snapshot?.widgets.find((candidate) => candidate.name === name);
      if (widget?.contentKind !== "html" || contentHeights.get(name) === height) {
        return;
      }
      update((state) => ({
        ...state,
        contentHeights: new Map(state.contentHeights).set(name, {
          height,
          revision: widget.revision,
        }),
      }));
    },
    remove: (widget) =>
      applyOps(
        [{ kind: "widget_remove", name: widget.name }],
        t("board.announcement.removed", { title: widget.title || widget.name }),
      ),
    nudge: async (widget, direction) => {
      const widgets = activeWidgets(widget);
      const current = widgets.find((entry) => entry.name === widget.name);
      if (!current) {
        return;
      }
      const moved = nudge(
        boardWidgetGridItems(widgets, contentHeights),
        widget.name,
        direction,
      ).find((item) => item.name === widget.name);
      const neighbor = moved && widgets[moved.order];
      if (!moved || !neighbor || neighbor.name === widget.name) {
        return;
      }
      await moveWidget(widget, moved.order, undefined, {
        geometry: new Map([
          [widget.name, { position: neighbor.position }],
          [neighbor.name, { position: current.position }],
        ]),
      });
    },
    focus: (widget, direction) => {
      const widgets = activeWidgets(widget);
      const index = widgets.findIndex((entry) => entry.name === widget.name);
      if (index < 0) {
        return;
      }
      const offset = direction === "left" || direction === "up" ? -1 : 1;
      const target = widgets[Math.max(0, Math.min(index + offset, widgets.length - 1))];
      if (!target || target.name === widget.name) {
        return;
      }
      patch({ focusName: target.name });
      queueMicrotask(() =>
        cells()
          .find((cell) => cell.name === target.name)
          ?.focusWidget(),
      );
    },
    focusChanged: (focusName) => patch({ focusName }),
    frameLoadFailed: async (name) => props().callbacks?.frameLoadFailed?.(name),
    widgetAppView: async (name, revision) =>
      (await props().callbacks?.widgetAppView?.(name, revision)) ?? { status: "stale" },
    refreshWidgetAppView: async (name, revision) =>
      (await props().callbacks?.refreshWidgetAppView?.(name, revision)) ?? { status: "stale" },
  };

  // --------------------------------------------------------------------------------------- Pointer

  let gestureListeners: (() => void)[] = [];

  function stopListening(): void {
    for (const stop of gestureListeners) {
      stop();
    }
    gestureListeners = [];
  }

  function beginGesture(
    mode: BoardPointerGesture["mode"],
    widget: BoardWidget,
    event: PointerEvent,
  ): void {
    const { active, canMutate, pageWidgetName, snapshot } = props();
    const { gesture, mutation } = presentation();
    const tab = activeTab();
    if (!active || !canMutate || event.button !== 0 || gesture || mutation || !snapshot || !tab) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    try {
      if (event.currentTarget instanceof HTMLElement) {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      }
    } catch {
      // The pointer is gone already. The listeners below work without the capture.
    }
    const items = boardWidgetGridItems(
      orderedWidgets(layoutWidgets(), tab.tabId),
      contentHeights,
      fitAutoContent(),
      pageWidgetName,
    );
    patch({
      previewItems: items,
      gesture: {
        mode,
        name: widget.name,
        originClientX: event.clientX,
        originClientY: event.clientY,
        originW: widget.sizeW,
        originH: effectiveBoardWidgetRows(
          widget,
          contentHeights.get(widget.name),
          boardChromeRowPx(),
        ),
        pointerId: event.pointerId,
        items,
      },
    });
    stopListening();
    gestureListeners = [
      listen(window, "pointermove", handlePointerMove),
      listen(window, "pointerup", handlePointerUp),
      listen(window, "pointercancel", handlePointerCancel),
    ];
  }

  /** Undefined where the widget cannot be dropped. */
  function pointerPreview(
    event: PointerEvent,
    gesture: BoardPointerGesture,
    items: readonly BoardGridItem[],
  ): PointerPreview | undefined {
    const board = grid();
    const maxItemHeight = fitAutoContent() ? BOARD_DOCUMENT_AUTO_MAX_ROWS : undefined;
    const pointer =
      gesture.mode === "move" ? document.elementFromPoint(event.clientX, event.clientY) : null;
    const tabTarget = pointer?.closest<HTMLElement>("[data-board-tab-id]");
    if (
      gesture.mode === "move" &&
      (tabTarget || !board || pointer?.closest(".board-grid") !== board)
    ) {
      const tabId =
        tabTarget?.closest("openclaw-board-view") === host ? tabTarget.dataset["boardTabId"] : "";
      return tabId && tabId !== activeTab()?.tabId && tabs().some((tab) => tab.tabId === tabId)
        ? { hoverTabId: tabId, items: gesture.items }
        : undefined;
    }
    const bounds = board?.getBoundingClientRect();
    const columnWidth = bounds
      ? Math.max(1, (bounds.width - BOARD_GRID_GAP * (BOARD_GRID_COLUMNS - 1)) / BOARD_GRID_COLUMNS)
      : BOARD_GRID_ROW_HEIGHT;
    const columnStep = columnWidth + BOARD_GRID_GAP;
    const rowStep = BOARD_GRID_ROW_HEIGHT + BOARD_GRID_GAP;
    if (gesture.mode === "resize") {
      return {
        hoverTabId: "",
        items: resize(
          gesture.items,
          gesture.name,
          gesture.originW + Math.round((event.clientX - gesture.originClientX) / columnStep),
          gesture.originH + Math.round((event.clientY - gesture.originClientY) / rowStep),
          maxItemHeight,
        ),
      };
    }
    if (!bounds) {
      return undefined;
    }
    const target = pointer?.closest<HTMLElement>("[data-widget-name]");
    return {
      hoverTabId: "",
      items: previewDrag(
        items,
        gesture.name,
        {
          name: target?.dataset["widgetName"],
          x: Math.floor((event.clientX - bounds.left) / columnStep),
          y: Math.floor((event.clientY - bounds.top) / rowStep),
        },
        maxItemHeight,
      ),
    };
  }

  /** The gesture of this pointer, unless the board has ended it meanwhile. */
  function gestureOf(event: PointerEvent): BoardPointerGesture | null {
    const { gesture } = presentation();
    return gesture?.pointerId === event.pointerId ? gesture : null;
  }

  function handlePointerMove(event: PointerEvent): void {
    const gesture = gestureOf(event);
    if (gesture) {
      const next = pointerPreview(event, gesture, presentation().previewItems);
      patch({
        previewItems: next?.items ?? gesture.items,
        hoverTabId: next?.hoverTabId ?? "",
      });
    }
  }

  function handlePointerUp(event: PointerEvent): void {
    const gesture = gestureOf(event);
    if (!gesture) {
      return;
    }
    const result = pointerPreview(event, gesture, presentation().previewItems);
    endGesture();
    const widget = layoutWidgets().find((entry) => entry.name === gesture.name);
    if (!widget || !result || !props().callbacks) {
      return;
    }
    const item = result.items.find((entry) => entry.name === gesture.name);
    if (gesture.mode === "resize") {
      if (item && (item.w !== gesture.originW || item.h !== gesture.originH)) {
        patch({ drop: { items: result.items, resized: widget.name } });
        // The board says that it failed.
        void cellCallbacks.resizeTo(widget, item.w, item.h).catch(() => undefined);
      }
      return;
    }
    const { hoverTabId } = result;
    const originalOrder = gesture.items.findIndex((entry) => entry.name === gesture.name);
    const position = hoverTabId ? nextPosition(hoverTabId) : (item?.order ?? originalOrder);
    if (!hoverTabId && position === originalOrder) {
      return;
    }
    if (!hoverTabId) {
      patch({ drop: { items: result.items } });
    }
    void moveWidget(widget, position, hoverTabId || undefined).catch(() => undefined);
  }

  function handlePointerCancel(event: PointerEvent): void {
    if (gestureOf(event)) {
      endGesture();
    }
  }

  function endGesture(): void {
    stopListening();
    update(withoutGesture);
  }

  const gesturing = computed(() => presentation().gesture !== null);
  effect(() => {
    if (!gesturing()) {
      stopListening();
    }
  });
  inject(DestroyRef).onDestroy(stopListening);

  // --------------------------------------------------------------------------------- For the view

  /** The board appears as a whole, once every widget on the first tab has something to show. */
  function reconcileInitialPresentation(): void {
    untracked(() => {
      if (
        presentation().initialLoading &&
        props().snapshot &&
        cells().every((cell) => cell.element.hidden || cell.presentationReady)
      ) {
        patch({ initialLoading: false });
      }
    });
  }

  return {
    presentation: presentation.asReadonly(),
    layoutWidgets,
    commandLayout,
    contentHeights,
    fitAutoContent,
    cellCallbacks,
    tabs,
    activeTab,
    reconcileInitialPresentation,
    selectTab(tabId: string): void {
      if (tabId !== activeTab()?.tabId && tabs().some((tab) => tab.tabId === tabId)) {
        props().callbacks?.selectTab(tabId);
      }
    },
    /** The same choice as in the menu of the widget, from a menu outside the board. */
    selectPageWidgetMenuItem(name: string, revision: number, value: string): void {
      const { active, activeTabId, canMutate, pageWidgetName, snapshot } = props();
      const widget = snapshot?.widgets.find((entry) => entry.name === name);
      if (
        active &&
        canMutate &&
        pageWidgetName === name &&
        widget?.revision === revision &&
        widget.tabId === activeTabId
      ) {
        cells()
          .find((cell) => cell.pageChrome() && cell.widget() === widget)
          ?.selectMenuItem(value);
      }
    },
    async teardown(): Promise<void> {
      endGesture();
      await Promise.all(cells().map((cell) => cell.teardown()));
    },
  };
}

type Edits = Pick<BoardPresentation, "commandGeometry" | "reportPlacements">;
const sameEdits = (left: Edits, right: Edits) =>
  left.commandGeometry === right.commandGeometry &&
  left.reportPlacements === right.reportPlacements;
