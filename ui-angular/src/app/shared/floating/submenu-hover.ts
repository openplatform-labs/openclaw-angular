import { listen } from "@ui/lib/reactive/listener.ts";
import { isOnTheWay, sideOf, type Point, type Side } from "./pointer-aim";

const OPEN_DELAY_MS = 200;
const CLOSE_DELAY_MS = 100;

export interface SubmenuHoverView {
  isOpen(): boolean;
  trigger(): HTMLElement | undefined;
  surface(): HTMLElement;
  open(trigger: HTMLElement): void;
  close(): void;
}

type Aim = { readonly apex: Point; readonly side: Side; readonly stop: () => void };

/**
 * Opens a submenu under a resting mouse and closes it when the mouse goes elsewhere. The way from
 * the trigger to the submenu leads over other rows, so a triangle between the two is left alone.
 */
export class SubmenuHover {
  private openTimer: ReturnType<typeof setTimeout> | undefined;
  private closeTimer: ReturnType<typeof setTimeout> | undefined;
  private aim: Aim | undefined;

  constructor(private readonly view: SubmenuHoverView) {}

  enter(trigger: HTMLElement): void {
    this.keep();
    if (!this.view.isOpen()) {
      this.openTimer ??= setTimeout(() => {
        this.openTimer = undefined;
        this.view.open(trigger);
      }, OPEN_DELAY_MS);
    }
  }

  leave(event: PointerEvent): void {
    this.cancelOpen();
    const trigger = this.view.trigger();
    if (event.pointerType !== "mouse" || !trigger || !this.view.isOpen()) {
      return;
    }
    const side = sideOf(
      trigger.getBoundingClientRect(),
      this.view.surface().getBoundingClientRect(),
    );
    this.aim?.stop();
    this.aim = {
      apex: { x: event.clientX, y: event.clientY },
      side,
      stop: listen(document, "pointermove", (move) => this.follow(move), {
        capture: true,
        passive: true,
      }),
    };
    this.closeSoon();
  }

  /** Whether the rows under this point must not react. */
  protects(event: PointerEvent): boolean {
    return (
      this.aim !== undefined &&
      isOnTheWay(this.aim.apex, this.view.surface().getBoundingClientRect(), this.aim.side, {
        x: event.clientX,
        y: event.clientY,
      })
    );
  }

  closeSoon(): void {
    this.closeTimer ??= setTimeout(() => {
      this.stop();
      this.view.close();
    }, CLOSE_DELAY_MS);
  }

  /** The mouse is on the trigger or in the submenu. */
  keep(): void {
    clearTimeout(this.closeTimer);
    this.closeTimer = undefined;
    this.aim?.stop();
    this.aim = undefined;
  }

  stop(): void {
    this.cancelOpen();
    this.keep();
  }

  private follow(event: PointerEvent): void {
    if (this.protects(event)) {
      // Only a mouse that rests on the way gives up.
      clearTimeout(this.closeTimer);
      this.closeTimer = undefined;
    } else {
      this.aim?.stop();
      this.aim = undefined;
    }
    this.closeSoon();
  }

  private cancelOpen(): void {
    clearTimeout(this.openTimer);
    this.openTimer = undefined;
  }
}
