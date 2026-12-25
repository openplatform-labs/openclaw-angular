import { DOCUMENT } from "@angular/common";
import { afterRenderEffect, inject, untracked } from "@angular/core";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";

/**
 * A button that a step removes or disables loses the focus to the page behind the dialog. After
 * each change of `step` this takes it back into the dialog, unless it is there already.
 */
export function keepDialogFocus(step: () => unknown): void {
  const modal = inject(ModalDialog);
  const document = inject(DOCUMENT);
  afterRenderEffect(() => {
    step();
    // The browser takes the focus from a disabled element only with the next frame. A Carbon element
    // has the property at once, and the attribute and its native button only later.
    let focused = document.activeElement;
    const disabled =
      focused?.matches(":disabled, [disabled]") ||
      (focused !== null && "disabled" in focused && focused.disabled === true);
    if (disabled) {
      while (focused?.shadowRoot?.activeElement) {
        focused = focused.shadowRoot.activeElement;
      }
      if (focused instanceof HTMLElement) {
        focused.blur();
      }
    }
    untracked(() => modal.focusContent());
  });
}
