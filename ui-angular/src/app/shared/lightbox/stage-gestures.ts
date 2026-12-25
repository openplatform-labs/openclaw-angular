import { listen } from "@ui/lib/reactive/listener.ts";

const SWIPE_THRESHOLD_PX = 56;
const SWIPE_AXIS_THRESHOLD_PX = 8;
const SLIDE_DURATION_MS = 180;
/** How far the pointer may move between press and release on the backdrop. */
const CLICK_TOLERANCE_PX = 4;

type Swipe = { pointerId: number; x: number; y: number; offset: number; horizontal: boolean };

export type StageGesturesOptions = {
  stage: HTMLElement;
  slide: () => HTMLElement | undefined;
  enlarged: () => boolean;
  reducedMotion: () => boolean;
  /** Whether a finger that goes down here may start a swipe. */
  canSwipe: (event: PointerEvent) => boolean;
  /** Whether the stage takes all events of that finger from the start. */
  captureSwipe: () => boolean;
  canMove: (delta: number) => boolean;
  swiped: (delta: number, offset: number) => void;
  backdropClicked: () => void;
};

/** Swiping to the next item, and closing with a click beside the item. */
export class StageGestures {
  /** A swipe is not the first half of a double tap. */
  suppressDoubleClick = false;
  private readonly touches = new Set<number>();
  private readonly stops: readonly (() => void)[];
  private swipe: Swipe | undefined;
  private backdrop: { pointerId: number; x: number; y: number } | undefined;
  private animation: Animation | undefined;

  constructor(private readonly options: StageGesturesOptions) {
    const { stage } = options;
    this.stops = [
      listen(stage, "pointerdown", (event) => this.pointerDown(event), true),
      listen(stage, "pointermove", (event) => this.pointerMove(event)),
      listen(stage, "pointerup", (event) => this.pointerUp(event)),
      listen(stage, "pointercancel", (event) => this.pointerCancel(event)),
      listen(
        stage,
        "touchmove",
        (event) => {
          if (this.swipe?.horizontal && event.cancelable) {
            event.preventDefault();
          }
        },
        { passive: false },
      ),
    ];
  }

  /** 1 towards the next item with a finger moving to the left, or to the right in RTL. */
  get direction(): 1 | -1 {
    return getComputedStyle(this.options.stage).direction === "rtl" ? -1 : 1;
  }

  /** Lets the slide come to rest from `offset`. */
  settle(offset: number): void {
    this.animation?.cancel();
    const slide = this.options.slide();
    slide?.style.removeProperty("transform");
    if (slide?.isConnected && offset && !this.options.reducedMotion()) {
      this.animation = slide.animate(
        [{ transform: `translateX(${offset}px)` }, { transform: "translateX(0)" }],
        { duration: SLIDE_DURATION_MS, easing: "ease-out" },
      );
    }
  }

  cancelSwipe(): void {
    const offset = this.swipe?.offset ?? 0;
    this.swipe = undefined;
    this.settle(offset);
  }

  stopAnimation(): void {
    this.animation?.cancel();
  }

  dispose(): void {
    this.stops.forEach((stop) => stop());
    this.swipe = undefined;
    this.touches.clear();
    this.stopAnimation();
  }

  private pointerDown(event: PointerEvent): void {
    const { stage } = this.options;
    if (event.pointerType === "touch") {
      this.touches.add(event.pointerId);
      if (this.touches.size > 1) {
        this.cancelSwipe();
        this.backdrop = undefined;
        return;
      }
    }
    this.suppressDoubleClick = false;
    this.backdrop = undefined;
    if (event.button !== 0 || !event.isPrimary) {
      return;
    }
    const { pointerId, clientX: x, clientY: y } = event;
    const beside = event.target === stage || event.target === this.options.slide();
    if (beside) {
      this.backdrop = { pointerId, x, y };
    }
    if (event.pointerType === "touch" && this.options.canSwipe(event)) {
      this.stopAnimation();
      this.swipe = { pointerId, x, y, offset: 0, horizontal: false };
      if (this.options.captureSwipe()) {
        stage.setPointerCapture?.(pointerId);
      }
    } else if (beside) {
      stage.setPointerCapture?.(pointerId);
    }
  }

  private pointerMove(event: PointerEvent): void {
    const { swipe } = this;
    if (!swipe || swipe.pointerId !== event.pointerId) {
      return;
    }
    if (this.options.enlarged() || this.touches.size !== 1) {
      this.cancelSwipe();
      return;
    }
    const x = event.clientX - swipe.x;
    const y = event.clientY - swipe.y;
    if (!swipe.horizontal) {
      if (Math.max(Math.abs(x), Math.abs(y)) < SWIPE_AXIS_THRESHOLD_PX) {
        return;
      }
      this.backdrop = undefined;
      this.suppressDoubleClick = true;
      if (Math.abs(y) >= Math.abs(x)) {
        this.cancelSwipe();
        return;
      }
      swipe.horizontal = true;
      this.options.stage.setPointerCapture?.(event.pointerId);
    }
    // At either end the item follows the finger only a little.
    swipe.offset = this.options.canMove(this.delta(x)) ? x : x * 0.2;
    const slide = this.options.slide();
    if (slide) {
      slide.style.transform = `translateX(${swipe.offset}px)`;
    }
  }

  private pointerUp(event: PointerEvent): void {
    this.touches.delete(event.pointerId);
    const { swipe, backdrop } = this;
    if (swipe?.pointerId === event.pointerId) {
      this.swipe = undefined;
      if (swipe.horizontal) {
        const delta = this.delta(swipe.offset);
        if (
          Math.abs(swipe.offset) >= SWIPE_THRESHOLD_PX &&
          !this.options.enlarged() &&
          this.options.canMove(delta)
        ) {
          this.options.swiped(delta, swipe.offset);
        } else {
          this.settle(swipe.offset);
        }
        return;
      }
    }
    this.backdrop = undefined;
    const { stage } = this.options;
    const released = stage.ownerDocument.elementFromPoint?.(event.clientX, event.clientY);
    if (
      event.button === 0 &&
      event.isPrimary &&
      backdrop?.pointerId === event.pointerId &&
      (released === stage || released === this.options.slide()) &&
      Math.hypot(event.clientX - backdrop.x, event.clientY - backdrop.y) <= CLICK_TOLERANCE_PX
    ) {
      this.options.backdropClicked();
    }
  }

  private pointerCancel(event: PointerEvent): void {
    this.touches.delete(event.pointerId);
    this.backdrop = undefined;
    this.cancelSwipe();
  }

  private delta(offset: number): 1 | -1 {
    return offset * this.direction < 0 ? 1 : -1;
  }
}
