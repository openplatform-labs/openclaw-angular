import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { DIALOG_REF } from "../../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../shared/session-actions/views/dialogs/dialog-state";
import { showOpenClawIdDialog, type OpenClawIdDialogState } from "../account/dialogs/open-dialog";
import { EnrollmentActions, EnrollmentReview } from "./enrollment-review";
import { EnrollmentReviewState } from "./enrollment-review.state";
import { keepDialogFocus } from "./keep-dialog-focus";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

type EnrollmentTarget = {
  readonly gateway: ApplicationGateway;
  readonly client: GatewayBrowserClient;
  /** `gateway.connectionRevision` when the person opened the dialog. */
  readonly revision: number;
};

/** A review for one connection. It ends with that. */
class EnrollmentDialogState implements OpenClawIdDialogState {
  readonly review: EnrollmentReviewState;
  #stop: (() => unknown) | undefined;

  constructor(
    private readonly target: EnrollmentTarget,
    private readonly finish: (value: undefined) => void,
  ) {
    this.review = new EnrollmentReviewState({ ...target, current: () => this.#current() });
  }

  start(): void {
    if (!this.#current()) {
      this.finish(undefined);
      return;
    }
    this.#stop = this.target.gateway.subscribe(() => {
      if (!this.#current()) {
        this.finish(undefined);
      }
    });
    this.review.start();
  }

  close(): void {
    this.#stop?.();
    this.review.close();
  }

  #current(): boolean {
    const { gateway, client, revision } = this.target;
    return (
      gateway.snapshot.phase === "connected" &&
      gateway.snapshot.client === client &&
      gateway.connectionRevision === revision
    );
  }
}

@Component({
  selector: "app-enrollment-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    EnrollmentActions,
    EnrollmentReview,
    ModalActions,
    TranslatePipe,
  ],
  template: `
    <div class="oc-dialog">
      <openclaw-dialog-header
        [title]="'openclawId.approveAnotherDevice' | t"
        (closeRequest)="dialog.cancel()"
      />
      <app-enrollment-review class="oc-dialog__body" [review]="review" />
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button kind="secondary" size="md" (click)="dialog.cancel()">{{
          "common.close" | t
        }}</cds-button>
        <app-enrollment-actions [review]="review" />
      </openclaw-modal-actions>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrollmentDialog {
  protected readonly dialog = inject(DIALOG_REF);
  protected readonly review = injectDialogState(EnrollmentDialogState).review;

  constructor() {
    inject(ModalDialog).width.set("560px");
    keepDialogFocus(() => [this.review.step(), this.review.busy()]);
  }
}

/** Substitute for ui/src/components/openclaw-id/enrollment-dialog.tsx. */
export function showEnrollmentDialog(target: EnrollmentTarget): Promise<void> {
  return showOpenClawIdDialog<undefined>({
    label: t("openclawId.approveAnotherDevice"),
    cancelValue: undefined,
    content: EnrollmentDialog,
    createState: (finish) => new EnrollmentDialogState(target, finish),
  });
}
