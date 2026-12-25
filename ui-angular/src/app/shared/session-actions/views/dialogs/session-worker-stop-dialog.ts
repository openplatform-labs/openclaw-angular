import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import stop from "@carbon/icons/es/stop--filled/16.js";
import { registerSessionMachineDetailsEnglish } from "@ui/i18n/locales/en-session-machine-details.ts";
import { registerSessionMenuEnglish } from "@ui/i18n/locales/en-session-menu.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { DIALOG_REF } from "../../../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { SessionWorkerStop } from "../../../../pages/chat/session-features/substitutes/session-worker-stop-dialog";
import { CdsButton } from "../../../carbon/elements/button";
import { IconDirective } from "../../../carbon/icon.directive";
import { DialogHeader } from "../../../dialogs/dialog-header";
import { ModalActions } from "../../../dialogs/modal-actions";
import { ModalDialog } from "../../../dialogs/modal-dialog";
import { Spinner } from "../../../ui/spinner";
import { injectDialogState } from "./dialog-state";

registerEnglishCatalog(registerSessionMenuEnglish);
registerEnglishCatalog(registerSessionMachineDetailsEnglish);

/** Asks before the machine of a session is stopped, and stays while it stops. */
@Component({
  selector: "openclaw-session-worker-stop-dialog",
  imports: [CdsButton, DialogHeader, IconDirective, ModalActions, Spinner, TranslatePipe],
  template: `
    <div class="oc-dialog" [attr.aria-busy]="state.pending() ? 'true' : null">
      <openclaw-dialog-header
        [title]="state.title"
        [description]="state.description"
        [closeDisabled]="state.pending()"
        (closeRequest)="dialog.cancel()"
      />
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button
          data-modal-primary-focus
          kind="secondary"
          size="md"
          [disabled]="state.pending()"
          (click)="dialog.cancel()"
          >{{ "common.cancel" | t }}</cds-button
        >
        <cds-button
          class="session-worker-stop__submit"
          kind="danger"
          size="md"
          [disabled]="state.pending()"
          (click)="state.confirm()"
        >
          <span class="labels">
            <span [class.away]="state.pending()" [attr.aria-hidden]="state.pending()">
              <svg [appIcon]="stop"></svg>
              {{ "sessionsView.stopWorkerConfirmAction" | t }}
            </span>
            <span [class.away]="!state.pending()" [attr.aria-hidden]="!state.pending()">
              <app-spinner [size]="16" />
              {{ "sessionsView.workerStopping" | t }}
            </span>
          </span>
        </cds-button>
      </openclaw-modal-actions>
      <span class="sr-only" role="status">{{
        state.pending() ? ("sessionsView.workerStopping" | t) : ""
      }}</span>
    </div>
  `,
  styles: `
    /* Both labels are always there, so that the button keeps its size. */
    .labels {
      display: grid;
      min-width: 84px;

      > span {
        display: flex;
        grid-area: 1 / 1;
        gap: var(--space-2);
        align-items: center;
        justify-content: center;
      }

      > .away {
        visibility: hidden;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionWorkerStopDialog {
  protected readonly dialog = inject(DIALOG_REF);
  protected readonly state = injectDialogState(SessionWorkerStop);
  protected readonly stop = stop;

  constructor() {
    inject(ModalDialog).width.set("400px");
  }
}
