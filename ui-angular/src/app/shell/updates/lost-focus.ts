import { DOCUMENT } from "@angular/common";
import { afterRenderEffect, effect, inject, untracked } from "@angular/core";

/**
 * Calls `restore` when a change of `state` removes the focused element, which would leave keyboard
 * users at the start of the page. Focus that is elsewhere stays there. Call it in a component.
 */
export function restoreLostFocus(state: () => unknown, restore: () => void): void {
  const document = inject(DOCUMENT);
  let focused: Element | null = null;
  // An effect of a component runs before its view changes.
  effect(() => {
    state();
    focused = document.activeElement;
  });
  afterRenderEffect(() => {
    state();
    if (focused && !focused.isConnected) {
      untracked(restore);
    }
  });
}
