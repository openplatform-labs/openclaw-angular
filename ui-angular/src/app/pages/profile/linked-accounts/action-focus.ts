import { DOCUMENT } from "@angular/common";
import { afterRenderEffect, ElementRef, inject } from "@angular/core";

type Control = HTMLElement & { disabled?: boolean; updateComplete?: Promise<unknown> };

/**
 * An action here disables its own button and then puts others in its place, so the focus would be
 * lost. This gives it to the next control of the same row, unless the person moved it meanwhile.
 * Call it in the constructor; `state` is what the rows show.
 */
export function followActionFocus(state: () => unknown): void {
  const document = inject(DOCUMENT);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  let row: Element | null = null;
  host.addEventListener("click", ({ target }) => {
    row = target instanceof Element ? target.closest(".settings-row") : null;
  });
  const lost = () => !document.activeElement || document.activeElement === document.body;
  afterRenderEffect(() => {
    state();
    if (!row) return;
    if (!lost()) {
      // Still on the button, which may go in the next step, or already somewhere else.
      if (!row.contains(document.activeElement)) row = null;
      return;
    }
    const place = row.isConnected ? row : host;
    const control = [
      ...place.querySelectorAll<Control>(
        ".settings-row__control :is(button, cds-button, a[href], .picker-select__trigger)",
      ),
    ].find((candidate) => !candidate.disabled);
    if (!control) return;
    row = null;
    void Promise.resolve(control.updateComplete).then(() => {
      if (lost()) control.focus({ preventScroll: true });
    });
  });
}
