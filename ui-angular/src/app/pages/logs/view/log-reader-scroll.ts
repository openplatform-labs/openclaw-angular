import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { LogWindow } from "./log-window";

const FOLLOW_RELEASE_PX = 24;
const READER_INTENT_MS = 200;
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home"]);

type LogReaderScrollOptions = {
  readonly stream: HTMLElement;
  readonly window: LogWindow;
  autoFollow(): boolean;
  setAutoFollow(follow: boolean): void;
  /** The reader touched the list, so a position that is still to be restored is out of date. */
  readerInput(): void;
};

/**
 * Tells scrolling by the reader from scrolling by the list: following stops when the reader goes
 * up, and starts again when the reader comes back to the end.
 */
export class LogReaderScroll {
  private readonly inputFrame = {};
  private readonly stops: (() => void)[];
  private stopPointer: (() => void) | undefined;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  /** What scrolls now is the reader. */
  private intent = false;
  private holdsPointer = false;
  private leftEnd = false;
  private lastTop = 0;

  constructor(private readonly options: LogReaderScrollOptions) {
    const { stream } = options;
    const passive = { passive: true };
    this.stops = [
      listen(stream, "scroll", () => this.follow(), passive),
      listen(stream, "scrollend", () => this.finish()),
      listen(stream, "wheel", (event) => this.begin(event), passive),
      listen(stream, "touchstart", () => this.begin(), passive),
      listen(stream, "pointerdown", () => this.hold()),
      listen(stream, "keydown", (event) => this.key(event)),
    ];
  }

  destroy(): void {
    this.stops.forEach((stop) => stop());
    this.stopPointer?.();
    clearTimeout(this.idleTimer);
    cancelLayout(this.inputFrame);
  }

  private get distance(): number {
    const { stream } = this.options;
    return stream.scrollHeight - stream.scrollTop - stream.clientHeight;
  }

  private begin(event?: WheelEvent): void {
    const { stream, window } = this.options;
    this.announce();
    const { distance } = this;
    this.leftEnd ||= distance >= 2;
    window.yieldToReader();
    this.intent = true;
    clearTimeout(this.idleTimer);
    cancelLayout(this.inputFrame);
    // This wheel will move the list, and the scroll event may take long: the intent waits for it.
    const moves =
      event !== undefined &&
      Math.abs(event.deltaY) > Math.abs(event.deltaX) &&
      (event.deltaY > 0 ? distance >= 2 : stream.scrollTop > 0);
    if (!moves) scheduleLayout(this.inputFrame, () => this.startIdleTimer());
  }

  private hold(): void {
    this.announce();
    this.stopPointer?.();
    this.holdsPointer = true;
    this.extendIntent();
    const view = this.options.stream.ownerDocument;
    const release = (event: PointerEvent) => {
      // A release outside of the window sends no event. A move without buttons shows it.
      if (event.type === "pointermove" && event.buttons !== 0) return;
      this.holdsPointer = false;
      this.extendIntent();
      this.stopPointer?.();
    };
    const stops = (["pointerup", "pointercancel", "pointermove"] as const).map((type) =>
      listen(view, type, release),
    );
    this.stopPointer = () => stops.forEach((stop) => stop());
  }

  private key(event: KeyboardEvent): void {
    if (SCROLL_KEYS.has(event.key)) this.begin();
    if (event.key !== "End") return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    this.options.window.scrollToEndNow();
    if (!this.options.autoFollow()) this.options.setAutoFollow(true);
  }

  private follow(): void {
    const { stream, window } = this.options;
    const { distance } = this;
    const movedUp = stream.scrollTop < this.lastTop;
    this.lastTop = stream.scrollTop;
    if (this.intent) {
      if ("onscrollend" in stream) {
        cancelLayout(this.inputFrame);
        clearTimeout(this.idleTimer);
      } else {
        this.extendIntent();
      }
    }
    if (Math.abs(distance) < 2 && !(this.intent && movedUp)) {
      window.scrollToEndNow();
      if (this.intent && this.leftEnd && !this.options.autoFollow()) {
        this.options.setAutoFollow(true);
      }
      this.leftEnd = false;
    } else if (this.intent && distance > 0) {
      this.leftEnd = true;
      if (movedUp && distance > FOLLOW_RELEASE_PX && this.options.autoFollow()) {
        this.options.setAutoFollow(false);
      }
    }
  }

  private finish(): void {
    if (this.options.window.awaitsScroll) return;
    clearTimeout(this.idleTimer);
    this.intent = this.holdsPointer;
  }

  private announce(): void {
    this.options.window.cancelRestore();
    this.options.readerInput();
  }

  private extendIntent(): void {
    this.intent = true;
    cancelLayout(this.inputFrame);
    this.startIdleTimer();
  }

  private startIdleTimer(): void {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.intent = this.holdsPointer;
    }, READER_INTENT_MS);
  }
}
