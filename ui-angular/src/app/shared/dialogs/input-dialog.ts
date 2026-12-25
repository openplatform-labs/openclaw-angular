import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  viewChild,
} from "@angular/core";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import type { InputDialogRef } from "../../core/dialogs/dialog-ref";
import { CdsButton } from "../carbon/elements/button";
import { CdsTextInput } from "../carbon/elements/text-input";
import { DialogHeader } from "./dialog-header";
import { ModalActions } from "./modal-actions";
import { ModalDialog } from "./modal-dialog";

/** One text field that is saved while the dialog stays open, or returned at once. */
@Component({
  selector: "openclaw-input-dialog",
  imports: [CdsButton, CdsTextInput, DialogHeader, ModalActions, ModalDialog],
  template: `
    @let ref = dialog();
    <openclaw-modal-dialog
      [label]="ref.title"
      [description]="ref.label"
      [returnFocusTarget]="ref.returnFocusOverride"
      [returnFocusFallback]="ref.returnFocus"
      (modalCancel)="ref.cancel() || $event.preventDefault()"
    >
      <form
        class="oc-dialog"
        spellcheck="false"
        [attr.aria-busy]="ref.saving() ? 'true' : null"
        (submit)="$event.preventDefault()"
        (keydown)="keydown($event)"
        (keyup)="clearCompositionEnd($event)"
        (focusout)="clearCompositionEnd($event)"
        (compositionend)="recordCompositionEnd($event)"
      >
        <openclaw-dialog-header
          [title]="ref.title"
          [closeDisabled]="ref.saving()"
          (closeRequest)="ref.cancel()"
        />
        <div class="oc-dialog__body">
          <cds-text-input
            #field
            data-modal-primary-focus
            name="value"
            autocomplete="off"
            size="md"
            [label]="ref.label"
            [hideLabel]="!ref.labelVisible"
            [disabled]="ref.saving()"
            [invalid]="ref.invalid()"
            [value]="ref.value()"
            (valueChange)="ref.setValue($event)"
          >
            <span slot="helper-text" class="message"></span>
            @if (ref.invalid()) {
              <span slot="invalid-text" class="message" role="alert">{{ ref.error() }}</span>
            }
          </cds-text-input>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button kind="secondary" size="md" [disabled]="ref.saving()" (click)="ref.cancel()">{{
            ref.cancelLabel()
          }}</cds-button>
          <cds-button size="md" [disabled]="!ref.canSubmit()" (click)="ref.submit()">{{
            ref.submitLabel()
          }}</cds-button>
        </openclaw-modal-actions>
      </form>
    </openclaw-modal-dialog>
  `,
  styles: `
    /* Room for an error of two lines, so that the dialog keeps its size when one appears. */
    .message {
      display: block;
      min-block-size: 2lh;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InputDialog {
  readonly dialog = input.required<InputDialogRef>();

  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;
  private readonly field =
    viewChild.required<ElementRef<HTMLElementTagNameMap["cds-text-input"]>>("field");

  constructor() {
    afterRenderEffect(() => {
      const field = this.field().nativeElement;
      if (this.dialog().focusRequests() > 0) {
        // The field is still disabled until it has rendered.
        void field.updateComplete.then(() => field.focus({ preventScroll: true }));
      }
    });
  }

  /** Carbon's field and button do not submit a form, so Enter is handled here. */
  protected keydown(event: KeyboardEvent): void {
    if (event.key !== "Enter" || event.target !== this.field().nativeElement) {
      return;
    }
    event.preventDefault();
    if (!isComposingKeyboardEvent(event)) {
      void this.dialog().submit();
    }
  }
}
