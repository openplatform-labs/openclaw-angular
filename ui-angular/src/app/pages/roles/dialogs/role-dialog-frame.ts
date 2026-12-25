import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";

const CHOICES = new Set(["button", "checkbox", "radio", "reset", "submit"]);

/** The frame of the dialogs about roles. While `busy` it neither closes nor submits. */
@Component({
  selector: "app-role-dialog-frame",
  imports: [Button, DialogHeader, ModalActions, ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      [label]="heading()"
      [description]="description()"
      [width]="wide() ? '600px' : '520px'"
      (modalCancel)="dismiss($event)"
    >
      <form
        class="oc-dialog roles-dialog"
        (submit)="submit($event)"
        (keydown)="keydown($event)"
        (keyup)="clearCompositionEnd($event)"
        (focusout)="clearCompositionEnd($event)"
        (compositionend)="recordCompositionEnd($event)"
      >
        <openclaw-dialog-header
          [title]="heading()"
          [description]="description()"
          [closeDisabled]="busy()"
          (closeRequest)="dismiss()"
        />
        <div class="oc-dialog__body roles-dialog__body"><ng-content /></div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <button
            appButton
            type="button"
            kind="secondary"
            size="md"
            [disabled]="busy()"
            (click)="dismiss()"
          >
            {{ "rolesPage.cancel" | t }}
          </button>
          <button
            appButton
            type="submit"
            size="md"
            [kind]="danger() ? 'danger' : 'primary'"
            [busy]="busy()"
            [disabled]="blocked() && !busy()"
          >
            {{ busy() ? (busyLabel() ?? submitLabel()) : submitLabel() }}
          </button>
        </openclaw-modal-actions>
      </form>
    </openclaw-modal-dialog>
  `,
  styleUrls: ["../styles/role-notes.css", "../styles/role-dialogs.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoleDialogFrame {
  readonly heading = input.required<string>();
  readonly description = input.required<string>();
  readonly submitLabel = input.required<string>();
  readonly busyLabel = input<string>();
  readonly busy = input(false, { transform: flag });
  /** Something is still missing. */
  readonly blocked = input(false, { transform: flag });
  readonly danger = input(false, { transform: flag });
  readonly wide = input(false, { transform: flag });
  readonly dismissed = output();
  readonly confirmed = output();

  protected readonly clearCompositionEnd = clearCompositionEnd;
  protected readonly recordCompositionEnd = recordCompositionEnd;

  protected dismiss(event?: Event): void {
    if (this.busy()) {
      event?.preventDefault();
    } else {
      this.dismissed.emit();
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.blocked() && !this.busy()) this.confirmed.emit();
  }

  /** Enter in a Carbon field does not submit the form. */
  protected keydown(event: KeyboardEvent): void {
    const [field] = event.composedPath();
    if (
      event.key === "Enter" &&
      field instanceof HTMLInputElement &&
      !CHOICES.has(field.type) &&
      !isComposingKeyboardEvent(event)
    ) {
      this.submit(event);
    }
  }
}
