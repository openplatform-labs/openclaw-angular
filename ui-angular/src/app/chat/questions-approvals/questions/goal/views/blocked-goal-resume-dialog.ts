import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CdsButton } from "../../../../../shared/carbon/elements/button";
import { CdsTextarea } from "../../../../../shared/carbon/elements/textarea";
import { DialogHeader } from "../../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../../shared/dialogs/modal-dialog";
import type { GoalResumeDialog } from "../goal-actions";

/** Asks before a blocked goal starts another turn. The button that changes nothing has the focus. */
@Component({
  selector: "app-blocked-goal-resume-dialog",
  imports: [CdsButton, CdsTextarea, DialogHeader, ModalActions, ModalDialog],
  template: `
    @let view = dialog();
    <openclaw-modal-dialog
      [label]="view.title"
      [description]="view.description"
      (modalCancel)="keepBlocked()()"
    >
      <section class="oc-dialog">
        <openclaw-dialog-header
          [title]="view.title"
          [description]="view.description"
          (closeRequest)="keepBlocked()()"
        />
        <div class="oc-dialog__body">
          @if (view.lastNote; as note) {
            <div class="last-note">
              <span>{{ note.label }}</span>
              <div>{{ note.text }}</div>
            </div>
          }
          <cds-textarea
            #note
            [label]="view.noteLabel"
            [rows]="3"
            [maxCount]="view.noteLimit"
          ></cds-textarea>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button
            data-modal-primary-focus
            kind="secondary"
            size="md"
            (click)="keepBlocked()()"
            >{{ view.keepLabel }}</cds-button
          >
          <cds-button size="md" (click)="retry()(note.value.slice(0, view.noteLimit))">{{
            view.retryLabel
          }}</cds-button>
        </openclaw-modal-actions>
      </section>
    </openclaw-modal-dialog>
  `,
  styles: `
    .last-note {
      display: grid;
      gap: 6px;
      margin-block-end: 16px;
      font-size: var(--control-ui-text-sm);
      line-height: 1.4;

      & > span {
        color: var(--muted);
      }

      & > div {
        max-height: 30vh;
        overflow-y: auto;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockedGoalResumeDialog {
  readonly dialog = input.required<GoalResumeDialog>();
  readonly keepBlocked = input.required<() => void>();
  readonly retry = input.required<(note: string) => void>();
}
