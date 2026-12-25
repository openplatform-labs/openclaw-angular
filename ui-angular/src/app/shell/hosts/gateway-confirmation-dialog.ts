import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CdsButton } from "../../shared/carbon/elements/button";
import { DialogHeader } from "../../shared/dialogs/dialog-header";
import { ModalActions } from "../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import type { ShellModal } from "../root/shell-hosts.service";

/** A link leads to another gateway. No button has the focus, so that Enter does not switch. */
@Component({
  selector: "app-gateway-confirmation-dialog",
  imports: [CdsButton, DialogHeader, ModalActions, ModalDialog],
  template: `
    @let question = modal().confirmation;
    <openclaw-modal-dialog
      [label]="question.title"
      [description]="question.summary"
      (modalCancel)="question.cancel()"
    >
      <div class="oc-dialog">
        <openclaw-dialog-header
          [title]="question.title"
          [description]="question.summary"
          (closeRequest)="question.cancel()"
        />
        <div class="oc-dialog__body">
          <dl>
            <div>
              <dt>{{ question.currentLabel }}</dt>
              <dd>
                <code translate="no">{{ question.currentUrl }}</code>
              </dd>
            </div>
            <div>
              <dt>{{ question.nextLabel }}</dt>
              <dd>
                <code translate="no">{{ question.nextUrl }}</code>
              </dd>
            </div>
          </dl>
          <p>{{ question.notes.join(" ") }}</p>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button kind="secondary" size="md" (click)="question.cancel()">{{
            question.cancelLabel
          }}</cds-button>
          <cds-button size="md" (click)="question.confirm()">{{
            question.confirmLabel
          }}</cds-button>
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  // .gateway-switch in ui/src/styles/connection-surfaces.css.
  styles: `
    dl {
      display: grid;
      gap: var(--space-3);
      margin: 0;
    }

    dl > div {
      display: grid;
      gap: 2px;
      min-width: 0;
    }

    dt {
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
      font-weight: 600;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    dd {
      margin: 0;
    }

    code {
      color: var(--text-strong);
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayConfirmationDialog {
  readonly modal = input.required<ShellModal & { kind: "gateway" }>();
}
