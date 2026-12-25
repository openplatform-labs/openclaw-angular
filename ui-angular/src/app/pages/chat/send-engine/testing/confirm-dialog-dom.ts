import { Injectable, untracked } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ConfirmDialogOptions } from "../../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../../core/dialogs/ui-dialogs";

/**
 * Test support only. Shows confirmations as plain elements with the names that the ui/src tests
 * look for, and answers them through the real DialogService. For createEngineFixture, call
 * provideRenderedDialogs() alone.
 */
export function renderConfirmDialogs(): void {
  provideRenderedDialogs();
  TestBed.inject(DialogService);
}

export function provideRenderedDialogs(): void {
  TestBed.configureTestingModule({
    providers: [{ provide: DialogService, useClass: RenderedDialogs }, provideUiDialogs()],
  });
}

@Injectable()
class RenderedDialogs extends DialogService {
  override confirm(options: ConfirmDialogOptions): Promise<boolean> {
    const previous = untracked(this.active);
    const result = super.confirm(options);
    const dialog = untracked(this.active);
    if (dialog && dialog !== previous && dialog.kind === "confirm") {
      const element = document.createElement("openclaw-modal-dialog");
      const actions = document.createElement("openclaw-modal-actions");
      actions.append(
        button(untracked(dialog.cancelLabel), () => dialog.cancel()),
        button(dialog.confirmLabel, () => dialog.confirm()),
      );
      element.append(dialog.title, " ", dialog.message, actions);
      document.body.append(element);
      dialog.onSettled(() => element.remove());
    }
    return result;
  }
}

function button(label: string, press: () => void): HTMLButtonElement {
  const element = document.createElement("button");
  element.textContent = label;
  element.addEventListener("click", press);
  return element;
}
