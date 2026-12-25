import { afterRenderEffect, type ElementRef, type Signal } from "@angular/core";

/**
 * When a button replaces the view it is in, focus goes with it, and the keyboard has to start over.
 * Gives it to `target` then. Focus that is somewhere else stays there.
 */
export async function catchLostFocus(
  target: (HTMLElement & { readonly updateComplete?: Promise<unknown> }) | null,
): Promise<void> {
  // A new Carbon button can take focus only once it is drawn.
  await target?.updateComplete;
  const active = document.activeElement;
  if (target?.isConnected && (!active || active === document.body)) {
    target.focus({ preventScroll: true });
  }
}

/**
 * A button that is disabled while its work runs loses focus in Chrome and Firefox. Gives it back
 * when the work ends. Call it in the constructor of a component.
 */
export function returnFocusAfter(
  running: () => boolean,
  button: Signal<ElementRef<HTMLElement> | undefined>,
): void {
  let ran = false;
  afterRenderEffect(() => {
    const ended = ran && !running();
    ran = running();
    if (ended) {
      void catchLostFocus(button()?.nativeElement ?? null);
    }
  });
}
