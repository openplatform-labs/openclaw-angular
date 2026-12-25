import { DestroyRef, Directive, ElementRef, inject, Injectable } from "@angular/core";
import { createSetupMotion } from "@ui/components/openclaw-id/setup-motion.ts";

/**
 * Animates the steps of a setup and the height between them. The dialog provides it and calls
 * `start` with its body once it is on screen; the body carries the step in `data-step`.
 */
@Injectable()
export class SetupMotion {
  readonly motion = createSetupMotion();
  #stop: (() => void) | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.#stop?.());
  }

  start(body: HTMLElement): void {
    this.motion.body(body);
    this.#stop = this.motion.observe();
  }
}

/** A message that fades in when it changes. */
@Directive({ selector: "[appMotionSlot]" })
export class MotionSlot {
  constructor() {
    inject(SetupMotion).motion.slot(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}

/** The sign of a step whose parent carries the state in `data-state`. */
@Directive({ selector: "[appMotionMark]" })
export class MotionMark {
  constructor() {
    inject(SetupMotion).motion.mark(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
  }
}
