import { afterNextRender, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { ChatPositionIndex } from "@ui/pages/chat/components/chat-position-projection.ts";
import {
  POSITION_RAIL_MARKER_HEIGHT as MARKER_HEIGHT,
  positionRailWindowIndexes,
  resolvePositionRailReaderViewport,
  type PositionRailReaderState,
} from "@ui/pages/chat/components/chat-transcript-geometry.ts";
import { transcriptArraysEqual } from "@ui/pages/chat/components/chat-transcript-memo.ts";
import {
  readTranscriptViewport,
  subscribeTranscriptScroll,
  type TranscriptViewportMeasurement,
} from "@ui/pages/chat/components/chat-transcript-scroll-events.ts";
import type { ChatTranscriptSession } from "@ui/pages/chat/components/chat-transcript-session.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export { POSITION_RAIL_MARKER_HEIGHT } from "@ui/pages/chat/components/chat-transcript-geometry.ts";

export type PositionMarker = ChatPositionIndex["markers"][number];

/** Set on the element with the class `chat-position-rail` while there is something to scroll. */
const OVERFLOW = "data-overflow";
/** Set on the button of a marker whose message is in the viewport. */
const VISIBLE = "data-visible";
const MOVE_KEYS = ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home"];

export type PositionRailEntry = {
  readonly marker: PositionMarker;
  /** Place among all markers. The button is at `index * POSITION_RAIL_MARKER_HEIGHT`. */
  readonly index: number;
  /** 1 to 3 for the direct neighbours of the hovered marker, for a lens effect. */
  readonly hoverDistance?: number;
};

export type PositionRailView = {
  /** Number of markers, of which only the ones near the viewport are in `entries`. */
  readonly count: number;
  readonly entries: readonly PositionRailEntry[];
  readonly hoveredId: string | null;
  /** The message to preview next to the rail. */
  readonly previewMarker: PositionMarker | undefined;
  /** The current message of a marker whose reply is still being written. */
  readonly resolveLiveMessage: ChatPositionIndex["resolveLiveMessage"];
};

type PreviewLayout = (marker: HTMLElement | undefined, center: number, height: number) => void;

/** The jump targets beside the transcript: one marker per user message and reply. */
export interface PositionRail {
  /** Undefined without markers: render no rail. */
  readonly view: Signal<PositionRailView | undefined>;
  /** The scrolling list of markers. It is inside `.chat-position-rail`, inside `.chat-thread`. */
  bindScroller(element?: Element): void;
  /**
   * The button of one marker. The rail keeps its `aria-current`, `data-visible` and `tabindex`,
   * because they change with every scroll, without a render.
   */
  bindMarker(id: string, element?: HTMLButtonElement): void;
  /** Places the preview. It is called with the marker and the centre of it in the rail. */
  bindPreview(layout?: PreviewLayout): void;
  /** Call it for a key press in the preview, which Escape closes. */
  dismissPreview(event: KeyboardEvent): void;
  scrolled(): void;
  pointerLeft(): void;
  markerHovered(id: string): void;
  markerFocused(id: string, event: FocusEvent): void;
  markerBlurred(): void;
  markerKeyDown(index: number, event: KeyboardEvent): void;
  /** Scrolls the transcript to the message. False when no loaded row has it. */
  select(marker: PositionMarker): boolean;
}

export type PositionRailOptions = AdapterOptions & {
  positions: () => ChatPositionIndex;
  session: () => ChatTranscriptSession | undefined;
};

type RailInteraction = {
  hoveredId: string | null;
  focusedId: string | null;
  dismissed: boolean;
};
const initialInteraction = (): RailInteraction => ({
  hoveredId: null,
  focusedId: null,
  dismissed: false,
});

function syncOverflow(scroller: HTMLElement | undefined, overflowing: boolean): boolean {
  const rail = scroller?.closest<HTMLElement>(".chat-position-rail");
  if (!rail || rail.hasAttribute(OVERFLOW) === overflowing) {
    return false;
  }
  if (!overflowing && rail.contains(rail.ownerDocument.activeElement)) {
    rail.closest<HTMLElement>(".chat-thread")?.focus({ preventScroll: true });
  }
  rail.toggleAttribute(OVERFLOW, overflowing);
  return true;
}

function syncTabStop(markers: Iterable<HTMLElement>, tabStop: HTMLElement | undefined): void {
  if (!tabStop) {
    return;
  }
  for (const marker of markers) {
    marker.tabIndex = marker === tabStop ? 0 : -1;
  }
}

/** Angular version of ui/src/pages/chat/components/chat-position-rail-controller.ts. */
export function createPositionRail(options: PositionRailOptions): PositionRail {
  const injector = adapterInjector(createPositionRail, options);
  const view = signal<PositionRailView | undefined>(undefined);
  let connected = true;

  let session: ChatTranscriptSession | undefined;
  let positions: ChatPositionIndex | undefined;
  let interaction = initialInteraction();
  let previewLayout: PreviewLayout | undefined;
  let scrollElement: HTMLElement | undefined;
  let stopScrollerInput: (() => void)[] = [];
  let resizeObserver: ResizeObserver | undefined;
  let observationPending = false;
  let offsetPending = false;
  let refreshingWindow = false;
  let layoutFrame: number | undefined;
  let currentActiveId: string | undefined;
  let markerIds: string[] = [];
  let markerSource: ChatPositionIndex["markers"] | undefined;
  let markerIndexes = new Map<string, number>();
  let renderedIndexes: number[] = [];
  let viewportHeight: number | undefined;
  let viewportVisible = false;
  let viewportOffset = 0;
  let viewportInset = 0;
  let reservedOffset = 0;
  let viewportResizePending = false;
  let observedActiveId: string | undefined;
  let pendingFocusId: string | undefined;
  let restoringFocus = false;
  let pendingProjectionChange = false;
  let markerIdsByMessageId: ReadonlyMap<string, string> = new Map();
  let positionMessageIds: string[] = [];
  let positionMessageIndexes = new Map<string, number>();
  let markersChanged = true;
  const markerElements = new Map<string, HTMLButtonElement>();
  let transcriptElement: HTMLElement | undefined;
  let intersectionObserver: IntersectionObserver | undefined;
  let stopTranscriptScroll: (() => void) | undefined;
  let stopMessageElements: (() => void) | undefined;
  const observedMessages = new Map<Element, { id: string; messageId: string; visible: boolean }>();
  let visibleIds = new Set<string>();
  let initialVisibilityPending = true;
  let targetsChanged = true;
  let layoutVisible = false;
  let reader: PositionRailReaderState = { followingResize: false, followActive: false };

  /** After the render that shows the last `view`. */
  const settled = (callback: () => void) =>
    afterNextRender({ mixedReadWrite: callback }, { injector });

  const scheduleLayout = () => {
    if (layoutFrame !== undefined || !scrollElement) {
      return;
    }
    layoutFrame = requestAnimationFrame(() => {
      if (observationPending) {
        observeLayout();
      } else if (offsetPending && scrollElement) {
        viewportOffset = scrollElement.scrollTop;
      }
      offsetPending = false;
      layoutFrame = undefined;
      syncLayout();
    });
  };

  const observeLayout = () => {
    observationPending = false;
    const scroller = scrollElement;
    if (!scroller) {
      return;
    }
    const height = scroller.checkVisibility() ? scroller.clientHeight : 0;
    viewportVisible = height > 0;
    if (!viewportVisible) {
      layoutVisible = false;
      return;
    }
    const offset = scroller.scrollTop;
    const inset = Number.parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0;
    const geometryChanged =
      height !== viewportHeight || offset !== viewportOffset || inset !== viewportInset;
    viewportHeight = height;
    viewportOffset = offset;
    viewportInset = inset;
    viewportResizePending = session?.layout.viewportResizePending ?? false;
    const root = transcriptElement ?? scroller.closest<HTMLElement>(".chat-thread");
    if (root) {
      syncReaderViewport(readTranscriptViewport(root));
    }
    const visibleMessageIds = new Set<string>();
    for (const message of observedMessages.values()) {
      if (message.visible) {
        visibleMessageIds.add(message.messageId);
      }
    }
    const order = (id: string) => positionMessageIndexes.get(id) ?? 0;
    const visibleOrder = [...visibleMessageIds]
      .filter((id) => positionMessageIndexes.has(id))
      .sort((left, right) => order(left) - order(right));
    const activeMessageId = session?.activeMessageId(
      visibleOrder.length ? visibleOrder : positionMessageIds,
    );
    observedActiveId = activeMessageId ? markerIdsByMessageId.get(activeMessageId) : undefined;
    if (
      geometryChanged ||
      !layoutVisible ||
      reader.followActive ||
      (observedActiveId ?? markerIds[0]) !== currentActiveId
    ) {
      scheduleLayout();
    }
  };

  const requestObservation = () => {
    if (scrollElement && resizeObserver && !observationPending) {
      observationPending = true;
      scheduleLayout();
    }
  };

  const revealMarker = (id: string) => {
    const scroller = scrollElement;
    const index = markerIndexes.get(id);
    const height = viewportHeight ?? 0;
    if (!scroller || !viewportVisible || index === undefined) {
      return;
    }
    const top = index * MARKER_HEIGHT;
    const bottom = top + MARKER_HEIGHT;
    if (top < viewportOffset + viewportInset || bottom > viewportOffset + height - viewportInset) {
      const maxOffset = Math.max(markerIds.length * MARKER_HEIGHT - height, reservedOffset);
      viewportOffset = Math.max(0, Math.min((top + bottom - height) / 2, maxOffset));
      scroller.scrollTop = viewportOffset;
    }
  };

  const windowIndexes = () =>
    positionRailWindowIndexes(
      markerIds.length,
      markerIndexes,
      viewportOffset,
      viewportHeight ?? 0,
      currentActiveId ?? markerIds[0],
      interaction.focusedId,
      interaction.hoveredId,
      pendingFocusId,
    );

  /** Publishes the markers that are rendered now, and keeps the focus on its marker. */
  const refreshWindow = (revealOffset?: number) => {
    if (!connected || !session) {
      return;
    }
    const scroller = scrollElement;
    const focused = scroller?.ownerDocument.activeElement;
    const focusedId =
      focused instanceof HTMLElement ? focused.dataset["positionMarkerId"] : undefined;
    refreshingWindow = true;
    publish();
    settled(() => {
      refreshingWindow = false;
      if (!connected || !scroller || scroller !== scrollElement) {
        return;
      }
      if (
        !pendingFocusId &&
        focusedId &&
        focused instanceof HTMLElement &&
        scroller.contains(focused) &&
        scroller.ownerDocument.activeElement === scroller.ownerDocument.body
      ) {
        interaction.focusedId = focusedId;
        restoringFocus = true;
        try {
          focused.focus({ preventScroll: true });
        } finally {
          restoringFocus = false;
        }
      }
      if (viewportOffset === revealOffset) {
        scroller.scrollTop = revealOffset;
      }
    });
  };

  const focusMarker = (id: string) => {
    const scroller = scrollElement;
    const focused = scroller?.ownerDocument.activeElement;
    pendingFocusId = id;
    revealMarker(id);
    refreshWindow();
    settled(() => {
      if (!connected || pendingFocusId !== id) {
        return;
      }
      pendingFocusId = undefined;
      const active = scroller?.ownerDocument.activeElement;
      if (
        scroller === scrollElement &&
        (active === focused || active === scroller?.ownerDocument.body)
      ) {
        markerElements.get(id)?.focus({ preventScroll: true });
      }
    });
  };

  const disconnectVisibility = () => {
    stopTranscriptScroll?.();
    stopTranscriptScroll = undefined;
    stopMessageElements?.();
    stopMessageElements = undefined;
    scrollElement?.closest(".chat-position-rail")?.removeAttribute(OVERFLOW);
    intersectionObserver?.disconnect();
    intersectionObserver = undefined;
    transcriptElement = undefined;
    reader = { followingResize: false, followActive: reader.followActive };
    observedMessages.clear();
    for (const id of visibleIds) {
      markerElements.get(id)?.removeAttribute(VISIBLE);
    }
    markerElements.get(currentActiveId ?? "")?.setAttribute("aria-current", "false");
    visibleIds.clear();
    initialVisibilityPending = true;
    currentActiveId = undefined;
    observedActiveId = undefined;
  };

  /** Reads which messages are in the viewport before their first paint. */
  const prepareInitialLayout = (root: HTMLElement) => () => {
    syncVisibilityTargets();
    const box = root.getBoundingClientRect();
    const left = box.left + root.clientLeft;
    const top = box.top + root.clientTop;
    const right = box.right - (root.offsetWidth - root.clientWidth - root.clientLeft);
    const bottom = box.bottom - (root.offsetHeight - root.clientHeight - root.clientTop);
    const offset = root.scrollTop;
    const messages = [...observedMessages].map(
      ([element, message]) => [message, element.getBoundingClientRect()] as const,
    );
    return () => {
      const delta = root.scrollTop - offset;
      for (const [message, rect] of messages) {
        const width = Math.min(rect.right, right) - Math.max(rect.left, left);
        const height = Math.min(rect.bottom - delta, bottom) - Math.max(rect.top - delta, top);
        message.visible =
          width >= 0 && height >= 0 && (rect.width * rect.height === 0 || width * height > 0);
      }
      observeLayout();
      syncLayout();
    };
  };

  const connectTranscript = (root: HTMLElement) => {
    if (transcriptElement) {
      disconnectVisibility();
    }
    transcriptElement = root;
    stopTranscriptScroll = subscribeTranscriptScroll(root, (observation) => {
      if (observation.type === "offset") {
        requestObservation();
      } else if (observation.type === "input") {
        if (reader.followingResize) {
          reader.followActive = true;
          scheduleLayout();
        }
        reader.followingResize = false;
        reader.resizeTarget = undefined;
      } else if (observation.type === "resize" && layoutVisible && viewportHeight) {
        reader.followActive ||= observation.resumeFollow === true;
        syncReaderViewport(observation.viewport);
        requestObservation();
      }
    });
    intersectionObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const message = observedMessages.get(entry.target);
          const visible = entry.isIntersecting && entry.intersectionRatio > 0;
          if (message && message.visible !== visible) {
            message.visible = visible;
            scheduleLayout();
          }
        }
        observeLayout();
      },
      { root, threshold: [0, Number.EPSILON, 1] },
    );
    stopMessageElements = session?.messageElements.subscribe((previous) => {
      if (previous) {
        intersectionObserver?.unobserve(previous);
        observedMessages.delete(previous);
      }
      targetsChanged = true;
      scheduleLayout();
    }, prepareInitialLayout(root));
    targetsChanged = true;
  };

  const syncVisibilityTargets = () => {
    const root = scrollElement?.closest<HTMLElement>(".chat-thread");
    if (!root) {
      return;
    }
    if (root !== transcriptElement) {
      connectTranscript(root);
    }
    if (!targetsChanged) {
      return;
    }
    targetsChanged = false;
    const targets = new Set<Element>(
      [...(session?.messageElements.elements.values() ?? [])].filter((element) =>
        root.contains(element),
      ),
    );
    const messageIdFor = (element: Element) =>
      element.getAttribute("data-entry-id") ?? element.getAttribute("data-message-id");
    for (const [element, message] of observedMessages) {
      if (
        !targets.has(element) ||
        messageIdFor(element) !== message.messageId ||
        markerIdsByMessageId.get(message.messageId) !== message.id
      ) {
        intersectionObserver?.unobserve(element);
        observedMessages.delete(element);
      }
    }
    for (const element of targets) {
      const messageId = messageIdFor(element);
      const id = messageId ? markerIdsByMessageId.get(messageId) : undefined;
      if (messageId && id && !observedMessages.has(element)) {
        observedMessages.set(element, { id, messageId, visible: false });
        intersectionObserver?.observe(element);
      }
    }
  };

  const syncReaderViewport = (measured: TranscriptViewportMeasurement) => {
    const overflowing =
      measured.clientHeight > 0 && measured.scrollHeight - measured.clientHeight > 1;
    if (syncOverflow(scrollElement, overflowing) && !overflowing) {
      Object.assign(interaction, initialInteraction());
      refreshWindow();
    }
    const { state, scheduleLayout: needsLayout } = resolvePositionRailReaderViewport(
      reader,
      measured,
      markerElements.get(interaction.focusedId ?? "")?.matches(":focus-visible") ?? false,
    );
    reader = state;
    if (needsLayout) {
      scheduleLayout();
    }
  };

  const syncVisibleMarks = () => {
    const visible = new Set<string>();
    for (const message of observedMessages.values()) {
      if (message.visible) {
        visible.add(message.id);
      }
    }
    for (const id of visibleIds) {
      if (!visible.has(id)) {
        markerElements.get(id)?.removeAttribute(VISIBLE);
      }
    }
    for (const id of visible) {
      if (!visibleIds.has(id)) {
        markerElements.get(id)?.setAttribute(VISIBLE, "");
      }
    }
    visibleIds = visible;
    if (initialVisibilityPending && visible.size > 0) {
      reader.followActive = true;
      scheduleLayout();
    }
    const activeId = observedActiveId ?? markerIds[0];
    if (activeId !== currentActiveId) {
      markerElements.get(currentActiveId ?? "")?.setAttribute("aria-current", "false");
      currentActiveId = activeId;
      markerElements.get(activeId ?? "")?.setAttribute("aria-current", "true");
      if (!reader.followingResize) {
        reader.followActive = true;
      }
      scheduleLayout();
    }
  };

  const syncLayout = () => {
    const scroller = scrollElement;
    const height = viewportHeight ?? 0;
    if (!scroller || !viewportVisible || height === 0) {
      layoutVisible = false;
      return;
    }
    syncVisibilityTargets();
    const projectionChanged = pendingProjectionChange;
    pendingProjectionChange = false;
    const initialize = !layoutVisible || projectionChanged;
    layoutVisible = true;
    if (initialize) {
      reader.resizeTarget = undefined;
      reader.followingResize = false;
    }
    if (markersChanged) {
      if (projectionChanged) {
        scroller.style.removeProperty("--chat-position-scroll-top");
        reservedOffset = 0;
      }
      markersChanged = false;
      targetsChanged = true;
    }
    syncVisibleMarks();
    syncMarkerTabStop();
    const offsetBeforeReveal = viewportOffset;
    if (initialize || reader.followActive) {
      reader.followActive = viewportResizePending || observationPending;
      const focused = markerElements.get(interaction.focusedId ?? "");
      const current =
        (initialize || focused?.matches(":focus-visible") ? interaction.focusedId : undefined) ??
        currentActiveId;
      if (current) {
        revealMarker(current);
        if (visibleIds.size > 0) {
          initialVisibilityPending = false;
        }
      }
    }
    if (!transcriptArraysEqual(windowIndexes(), renderedIndexes)) {
      refreshWindow(viewportOffset === offsetBeforeReveal ? undefined : viewportOffset);
      syncMarkerTabStop();
    }
    reservedOffset = viewportOffset;
    scroller.style.setProperty("--chat-position-scroll-top", `${viewportOffset}px`);
    const contentBottom = markerIds.length * MARKER_HEIGHT;
    scroller.toggleAttribute("data-overflow-top", viewportOffset > 1);
    scroller.toggleAttribute("data-overflow-bottom", contentBottom - height - viewportOffset > 1);
    const previewId = interaction.hoveredId ?? interaction.focusedId;
    previewLayout?.(
      markerElements.get(previewId ?? ""),
      ((markerIndexes.get(previewId ?? "") ?? 0) + 0.5) * MARKER_HEIGHT - viewportOffset,
      height,
    );
  };

  const rovingId = () => interaction.focusedId ?? currentActiveId ?? markerIds[0] ?? "";
  const syncMarkerTabStop = () =>
    syncTabStop(markerElements.values(), markerElements.get(rovingId()));

  const bindScroller = (element?: Element) => {
    resizeObserver?.disconnect();
    resizeObserver = undefined;
    for (const stop of stopScrollerInput) {
      stop();
    }
    stopScrollerInput = [];
    observationPending = false;
    offsetPending = false;
    disconnectVisibility();
    markersChanged = true;
    layoutVisible = false;
    viewportHeight = undefined;
    viewportVisible = false;
    viewportOffset = 0;
    viewportInset = 0;
    reservedOffset = 0;
    viewportResizePending = false;
    if (layoutFrame !== undefined) {
      cancelAnimationFrame(layoutFrame);
      layoutFrame = undefined;
    }
    scrollElement = connected && element instanceof HTMLElement ? element : undefined;
    if (!scrollElement) {
      return;
    }
    // Moving the rail is not a movement of the reader in the transcript around it.
    stopScrollerInput = ["wheel", "touchstart", "touchmove"].map((type) =>
      listen(
        scrollElement!,
        type,
        (event: Event) => {
          reader.followActive = false;
          event.stopPropagation();
        },
        { passive: true },
      ),
    );
    reader.followActive = true;
    observationPending = true;
    resizeObserver = new ResizeObserver(observeLayout);
    resizeObserver.observe(scrollElement);
    settled(syncVisibilityTargets);
    scheduleLayout();
  };

  const dismissPreview = (event: KeyboardEvent) => {
    const rail = scrollElement?.closest(".chat-position-rail");
    if (
      event.key !== "Escape" ||
      event.defaultPrevented ||
      interaction.dismissed ||
      !rail ||
      getComputedStyle(rail).display === "none"
    ) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    interaction.hoveredId = null;
    interaction.dismissed = true;
    if (rail.contains(rail.ownerDocument.activeElement)) {
      rail.closest<HTMLElement>(".chat-thread")?.focus({ preventScroll: true });
    }
    refreshWindow();
  };

  const bindPreview = (layout?: PreviewLayout) => {
    previewLayout = layout;
    scheduleLayout();
  };

  const adoptSession = (next: ChatTranscriptSession | undefined) => {
    if (session === next) {
      return;
    }
    session = next;
    interaction = initialInteraction();
    pendingFocusId = undefined;
    viewportOffset = 0;
    viewportHeight = undefined;
    viewportVisible = false;
    layoutVisible = false;
    disconnectVisibility();
    markersChanged = true;
  };

  const adoptMarkers = ({ markers }: ChatPositionIndex) => {
    if (markers === markerSource) {
      return;
    }
    markerSource = markers;
    const ids = markers.map((marker) => marker.id);
    pendingProjectionChange ||= markerIds.some((id, index) => id !== ids[index]);
    markerIds = ids;
    markerIndexes = new Map(ids.map((id, index) => [id, index]));
    if (currentActiveId && !markerIndexes.has(currentActiveId)) {
      currentActiveId = undefined;
    }
    for (const field of ["focusedId", "hoveredId"] as const) {
      if (!markerIndexes.has(interaction[field] ?? "")) {
        interaction[field] = null;
      }
    }
    markersChanged = true;
  };

  const readEntries = (markers: ChatPositionIndex["markers"]): PositionRailEntry[] => {
    const hovered = renderedIndexes.findIndex(
      (index) => markers[index]?.id === interaction.hoveredId,
    );
    const hoveredIndex = renderedIndexes[hovered];
    return renderedIndexes.flatMap((index, rendered) => {
      const marker = markers[index];
      if (!marker) {
        return [];
      }
      const distance = Math.abs(rendered - hovered);
      const neighbour =
        hoveredIndex !== undefined &&
        distance > 0 &&
        distance <= 3 &&
        Math.abs(index - hoveredIndex) === distance;
      return [{ index, marker, ...(neighbour && { hoverDistance: distance }) }];
    });
  };

  const readView = (): PositionRailView | undefined => {
    if (!positions || !session) {
      return undefined;
    }
    const { markers, resolveLiveMessage } = positions;
    if (positions.markerIdsByMessageId !== markerIdsByMessageId) {
      targetsChanged = true;
      markerIdsByMessageId = positions.markerIdsByMessageId;
      positionMessageIds = [...markerIdsByMessageId.keys()];
      positionMessageIndexes = new Map(positionMessageIds.map((id, index) => [id, index]));
    }
    if (markers.length === 0) {
      bindPreview();
      bindScroller();
      Object.assign(interaction, initialInteraction());
      return undefined;
    }
    adoptMarkers(positions);
    if (!refreshingWindow && markersChanged) {
      requestObservation();
    }
    const indexes = windowIndexes();
    if (!transcriptArraysEqual(indexes, renderedIndexes) || markersChanged) {
      renderedIndexes = indexes;
    }
    if (markersChanged || targetsChanged || refreshingWindow || previewLayout) {
      scheduleLayout();
    }
    return {
      count: markers.length,
      entries: readEntries(markers),
      hoveredId: interaction.hoveredId,
      previewMarker: interaction.dismissed
        ? undefined
        : markers[markerIndexes.get(interaction.hoveredId ?? interaction.focusedId ?? "") ?? -1],
      resolveLiveMessage,
    };
  };
  const publish = () => untracked(() => view.set(readView()));

  effect(
    () => {
      const next = options.positions();
      const nextSession = options.session();
      untracked(() => {
        positions = next;
        adoptSession(nextSession);
        publish();
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    connected = false;
    pendingFocusId = undefined;
    bindPreview();
    bindScroller();
    Object.assign(interaction, initialInteraction());
  });

  return {
    view: view.asReadonly(),
    bindScroller,
    bindMarker(id, element) {
      if (!element) {
        markerElements.delete(id);
        return;
      }
      markerElements.set(id, element);
      element.dataset["positionMarkerId"] = id;
      element.setAttribute("aria-current", id === currentActiveId ? "true" : "false");
      element.toggleAttribute(VISIBLE, visibleIds.has(id));
      element.tabIndex = id === rovingId() ? 0 : -1;
    },
    bindPreview,
    dismissPreview,
    scrolled() {
      offsetPending = true;
      scheduleLayout();
    },
    pointerLeft() {
      interaction.hoveredId = null;
      refreshWindow();
    },
    markerHovered(id) {
      interaction.hoveredId = id;
      interaction.dismissed = false;
      refreshWindow();
    },
    markerFocused(id, event) {
      if (restoringFocus) {
        return;
      }
      const { currentTarget } = event;
      if (currentTarget instanceof HTMLElement && currentTarget.matches(":focus-visible")) {
        revealMarker(id);
      }
      interaction.focusedId = id;
      interaction.dismissed = false;
      refreshWindow();
      syncMarkerTabStop();
    },
    markerBlurred() {
      interaction.focusedId = null;
      syncMarkerTabStop();
      refreshWindow();
    },
    markerKeyDown(index, event) {
      const { key } = event;
      if (key === "Escape") {
        dismissPreview(event);
      } else if (key === "PageUp" || key === "PageDown") {
        event.stopPropagation();
      } else if (MOVE_KEYS.includes(key)) {
        const last = markerIds.length - 1;
        const step = key === "ArrowUp" || key === "ArrowLeft" ? -1 : 1;
        const next =
          key === "Home" ? 0 : key === "End" ? last : Math.max(0, Math.min(last, index + step));
        event.preventDefault();
        event.stopPropagation();
        const id = markerIds[next];
        if (event.currentTarget instanceof HTMLButtonElement && id) {
          focusMarker(id);
        }
      }
    },
    select: (marker) => session?.revealMessage(marker.anchorId) ?? false,
  };
}
