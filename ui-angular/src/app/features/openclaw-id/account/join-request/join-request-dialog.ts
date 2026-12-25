import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { JoinRequestPrompt } from "./join-request-prompt";

registerEnglishCatalog(registerOpenClawIdEnglish);

/** Somebody asks to join the Claw. */
@Component({
  selector: "app-join-request-dialog",
  imports: [CdsButton, DialogHeader, ModalActions, TranslatePipe],
  template: `
    @if (prompt.newest(); as request) {
      <div class="oc-dialog">
        <openclaw-dialog-header
          [title]="request.label"
          [description]="request.meta?.status ?? ''"
          (closeRequest)="prompt.later()"
        />
        <div class="oc-dialog__body" aria-live="polite">
          <p>{{ request.detail }}</p>
          @if (prompt.others(); as count) {
            <p class="more">{{ "openclawId.joinRequestMore" | t: { count: "" + count } }}</p>
          }
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <cds-button kind="secondary" size="md" (click)="prompt.later()">{{
            "openclawId.joinRequestLater" | t
          }}</cds-button>
          <cds-button data-modal-primary-focus size="md" (click)="prompt.review()">{{
            "openclawId.joinRequestReview" | t
          }}</cds-button>
        </openclaw-modal-actions>
      </div>
    }
  `,
  styles: `
    p {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .more {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JoinRequestDialog {
  protected readonly prompt = injectDialogState(JoinRequestPrompt);

  constructor() {
    inject(ModalDialog).width.set("452px");
  }
}
