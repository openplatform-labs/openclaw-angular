import { afterNextRender, type Injector } from "@angular/core";

/**
 * Call it after `control` has moved its own row or column. Its element is moved only when Angular
 * draws the new order, which can take the focus from it. The reused key handler looks before that.
 */
export function keepMovedFocus(control: EventTarget | null, injector: Injector): void {
  if (!(control instanceof HTMLElement) || document.activeElement !== control) return;
  afterNextRender(
    () => {
      const { activeElement, body } = document;
      if (control.isConnected && (!activeElement || activeElement === body)) {
        control.focus({ preventScroll: true });
      }
    },
    { injector },
  );
}
