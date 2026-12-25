import { afterRenderEffect, signal } from "@angular/core";

/**
 * Moves the focus to the area around a control that an event takes away or disables. The area is
 * the nearest parent that matches the selector and can have the focus.
 */
export function moveFocusToArea(event: Event, area: string): void {
  const { currentTarget: control } = event;
  if (control instanceof HTMLElement && control.contains(control.ownerDocument.activeElement)) {
    control.closest<HTMLElement>(area)?.focus({ preventScroll: true });
  }
}

/**
 * The same for a button that is only disabled until its action is done: once `ready` turns from
 * false to true, it gets the focus back, unless the person has gone somewhere else. `ready` may
 * still be true for a render after the click. Needs an injection context.
 */
export function createReturningFocus(ready: () => boolean, area: string): (event: Event) => void {
  const waiting = signal<HTMLElement | undefined>(undefined);
  let started = false;
  afterRenderEffect(() => {
    const button = waiting();
    if (!button) {
      return;
    }
    if (!ready()) {
      started = true;
      return;
    }
    if (!started) {
      return;
    }
    waiting.set(undefined);
    const around = button.closest(area);
    if (around && button.ownerDocument.activeElement === around) {
      button.focus({ preventScroll: true });
    }
  });
  return (event) => {
    const { currentTarget: button } = event;
    if (button instanceof HTMLElement && button.ownerDocument.activeElement === button) {
      started = false;
      waiting.set(button);
      moveFocusToArea(event, area);
    }
  };
}
