import { DestroyRef, inject, untracked } from "@angular/core";
import { createVelocityTracker, rubberBand } from "@ui/lib/motion/gesture.ts";
import { SHEET_SPRING, springEasing } from "@ui/lib/motion/spring.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  resolveMobileSheetRelease,
  type MobileSheetDrag,
} from "@ui/pages/chat/chat-mobile-host-release.ts";
import type { PaneMobileHost } from "../../../chat/contracts";

const MINIMUM_CONTENT_HEIGHT = 152;
const DRAG_THRESHOLD = 4;
const HEADER_CONTROLS = "button, a, input, select, textarea, [role='button'], [contenteditable]";

export type MobileSheetElements = {
  /** The area that the sheet moves in. */
  readonly region: () => HTMLElement;
  readonly sheet: () => HTMLElement;
  /** Height of the parts of the sheet that never scroll. Source: readMobileChromeHeight. */
  readonly chromeHeight: () => number;
};

type Drag = MobileSheetDrag & {
  readonly pointer: number;
  readonly y: number;
  readonly safeTop: number;
  readonly velocity: ReturnType<typeof createVelocityTracker>;
  bounds: number;
  moved: boolean;
};

export type MobileSheetGesture = {
  /** For the grabber. */
  start(event: PointerEvent): void;
  /** For the header, whose controls must stay usable. */
  startFromHeader(event: PointerEvent): void;
  move(event: PointerEvent): void;
  /** For pointerup and lostpointercapture. */
  end(event: PointerEvent): void;
  cancel(): void;
  /** For a click on the grabber, which does nothing right after a drag. */
  toggle(event: MouseEvent): void;
  /** For the button that makes the sheet higher or lower. */
  toggleExpanded(): void;
};

/** A page that opened as its own sheet keeps its height unless it says otherwise. */
export const canExpandSheet = (host: PaneMobileHost | undefined) =>
  host?.destination.page?.expandable !== false;
export const canResizeSheet = (host: PaneMobileHost | undefined) =>
  canExpandSheet(host) || host?.destination.page?.resizable === true;

/**
 * Drags the sheet of the phone layout. While a finger moves it, the position is written to custom
 * properties and not to signals: --mobile-live-height and --mobile-live-translate on the sheet,
 * --mobile-live-reserved, --motion-sheet, --motion-sheet-duration and data-mobile-dragging on the
 * region. `mobileHost` waits for --motion-sheet-duration before it removes a closed sheet.
 */
export function createMobileSheetDrag(
  mobileHost: () => PaneMobileHost | undefined,
  elements: MobileSheetElements,
  afterCommit: () => Promise<unknown>,
): MobileSheetGesture {
  let drag: Drag | undefined;
  let frame = 0;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  let suppressClick = false;
  let destroyed = false;
  const readHost = () => untracked(mobileHost);

  const visibleBottom = (bounds: DOMRect) => {
    const viewport = window.visualViewport;
    return viewport
      ? Math.min(bounds.height, viewport.height + viewport.offsetTop - bounds.top)
      : bounds.height;
  };
  const measure = (minimum: number, safeTop: number) => {
    const bounds = elements.region().getBoundingClientRect();
    const maximum = Math.max(minimum, visibleBottom(bounds) - safeTop);
    return {
      maximum,
      bounds: bounds.height,
      dock: Math.max(minimum, Math.min(bounds.height * 0.52, bounds.height - 200)),
      expanded: Math.min(maximum, bounds.height * 0.85, bounds.height - Math.max(24, safeTop)),
    };
  };

  const geometry = ({ height: current, minimum, maximum, bounds }: Drag) => {
    const height =
      current > maximum
        ? Math.min(bounds, maximum + rubberBand(current - maximum, bounds))
        : Math.max(minimum, current);
    const offset = Math.max(0, minimum - current);
    return { height, offset, visible: Math.max(0, height - offset) };
  };
  const paint = () => {
    frame = 0;
    if (!drag) {
      return;
    }
    const { height, offset } = geometry(drag);
    const sheet = elements.sheet().style;
    sheet.setProperty("--mobile-live-height", `${height}px`);
    sheet.setProperty("--mobile-live-translate", offset > 0 ? `0 ${offset}px` : "none");
    const reserved = drag.independent ? 0 : Math.max(0, Math.min(height, drag.dock) - offset);
    elements.region().style.setProperty("--mobile-live-reserved", `${reserved}px`);
  };
  const schedulePaint = () => {
    frame ||= requestAnimationFrame(paint);
  };
  const stopPaint = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    delete elements.region().dataset["mobileDragging"];
  };
  const clear = (keepHeight = false) => {
    stopPaint();
    elements.region().style.removeProperty("--mobile-live-reserved");
    elements.sheet().style.removeProperty("--mobile-live-translate");
    if (!keepHeight) {
      elements.sheet().style.removeProperty("--mobile-live-height");
    }
  };
  /** The new height of the sheet must be on screen before the dragged one goes away. */
  const clearAfterCommit = (keepHeight = false) => {
    void afterCommit().then(() => {
      if (!destroyed && !drag) {
        clear(keepHeight);
      }
    });
  };

  const settle = () => {
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
    const { style } = elements.region();
    style.removeProperty("--motion-sheet");
    style.removeProperty("--motion-sheet-duration");
  };
  const animate = (velocity: number) => {
    settle();
    const { easing, durationMs } = springEasing(
      SHEET_SPRING,
      Math.max(-20, Math.min(20, velocity)),
    );
    const { style } = elements.region();
    style.setProperty("--motion-sheet", `${durationMs}ms ${easing}`);
    style.setProperty("--motion-sheet-duration", `${durationMs}ms`);
    releaseTimer = setTimeout(() => {
      settle();
      if (!drag) {
        elements.sheet().style.removeProperty("--mobile-live-height");
      }
    }, durationMs + 50);
  };

  const start = (event: PointerEvent) => {
    const host = readHost();
    if (event.button !== 0 || !host || !canResizeSheet(host)) {
      return;
    }
    settle();
    suppressClick = false;
    const minimum = MINIMUM_CONTENT_HEIGHT + elements.chromeHeight();
    const safeTop =
      Number.parseFloat(
        getComputedStyle(elements.region()).getPropertyValue("--mobile-safe-top"),
      ) || 0;
    const { height } = elements.sheet().getBoundingClientRect();
    const velocity = createVelocityTracker();
    velocity.add(event.timeStamp, -event.clientY);
    drag = {
      ...measure(minimum, safeTop),
      pointer: event.pointerId,
      y: event.clientY,
      height,
      start: height,
      minimum,
      safeTop,
      independent: host.destination.page?.presentation === "sheet",
      moved: false,
      velocity,
    };
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  const stopViewport = window.visualViewport
    ? listen(window.visualViewport, "resize", () => {
        if (drag?.moved) {
          Object.assign(drag, measure(drag.minimum, drag.safeTop));
          schedulePaint();
        }
      })
    : undefined;
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    stopViewport?.();
    drag = undefined;
    settle();
    clear();
  });

  const toggleExpanded = () =>
    readHost()?.toggleExpanded(elements.sheet().getBoundingClientRect().height);

  return {
    start,
    startFromHeader(event) {
      if (event.target instanceof Element && !event.target.closest(HEADER_CONTROLS)) {
        start(event);
      }
    },
    move(event) {
      if (!drag || drag.pointer !== event.pointerId || !canResizeSheet(readHost())) {
        return;
      }
      drag.velocity.add(event.timeStamp, -event.clientY);
      const delta = drag.y - event.clientY;
      if (!drag.moved && Math.abs(delta) < DRAG_THRESHOLD) {
        return;
      }
      drag.moved = true;
      suppressClick = true;
      elements.region().dataset["mobileDragging"] = "true";
      drag.height = Math.max(0, drag.start + delta);
      schedulePaint();
    },
    end(event) {
      const completed = drag;
      drag = undefined;
      if (!completed?.moved) {
        return;
      }
      stopPaint();
      const velocity = completed.velocity.velocity(event.timeStamp);
      const release = resolveMobileSheetRelease(completed, velocity);
      const { visible } = geometry(completed);
      const host = readHost();
      if (release.kind === "close") {
        animate(visible > 0 ? -velocity / visible : 0);
        host?.close();
        clearAfterCommit(true);
        return;
      }
      const distance = release.height - visible;
      animate(Math.abs(distance) > 1 ? velocity / distance : 0);
      host?.resize(release.height, release.mode, release.mode === "expanded" ? completed.dock : 0);
      clearAfterCommit();
    },
    cancel() {
      clear();
      drag = undefined;
    },
    toggle(event) {
      if (canExpandSheet(readHost()) && (event.detail === 0 || !suppressClick)) {
        toggleExpanded();
      }
      suppressClick = false;
      drag = undefined;
    },
    toggleExpanded,
  };
}
