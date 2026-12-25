import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** Asks before memory files change. It stays open, and cannot be left, while the change runs. */
@Component({
  selector: "app-memory-import-confirmation",
  imports: [Button, DialogHeader, InlineAlert, ModalActions, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      [label]="heading()"
      [description]="description()"
      (modalCancel)="busy() ? $event.preventDefault() : dismissed.emit()"
    >
      <div class="oc-dialog memory-import__confirm">
        <openclaw-dialog-header
          [title]="heading()"
          [description]="description()"
          [closeDisabled]="busy()"
          (closeRequest)="dismissed.emit()"
        />
        <div class="oc-dialog__body">
          <app-inline-alert role="none" [tone]="danger() ? 'warning' : 'info'">{{
            note()
          }}</app-inline-alert>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <button
            appButton
            type="button"
            kind="secondary"
            size="md"
            data-modal-primary-focus
            [disabled]="busy()"
            (click)="dismissed.emit()"
          >
            {{ "common.cancel" | t }}
          </button>
          <button
            appButton
            type="button"
            size="md"
            [kind]="danger() ? 'danger' : 'primary'"
            [attr.data-test-id]="testId()"
            [busy]="busy()"
            [disabled]="!connected()"
            (click)="confirmed.emit()"
          >
            {{ confirmLabel() }}
          </button>
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportConfirmation {
  readonly heading = input.required<string>();
  readonly description = input.required<string>();
  readonly note = input.required<string>();
  readonly confirmLabel = input.required<string>();
  readonly testId = input.required<string>();
  /** Files are replaced or removed. */
  readonly danger = input(false, { transform: flag });
  readonly busy = input(false, { transform: flag });
  readonly connected = input.required<boolean>();
  readonly confirmed = output();
  readonly dismissed = output();
}
