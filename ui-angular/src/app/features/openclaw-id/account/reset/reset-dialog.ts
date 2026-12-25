import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { AutomationResetReviewPanel } from "../../../../shared/cards/automation-reset-review";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { Spinner } from "../../../../shared/ui/spinner";
import { keepDialogFocus } from "../../people/keep-dialog-focus";
import { showOpenClawIdDialog } from "../dialogs/open-dialog";
import { RemoteAccessReset, type ResetTarget } from "./remote-access-reset";
import { ResetApprovalView } from "./reset-approval";
import { ResetImpactView } from "./reset-impact";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

const STATES = {
  idle: "openclawId.resetLoading",
  waiting_keys: "openclawId.resetWaiting",
  keys: "openclawId.resetKeys",
  planned: "openclawId.resetPlanned",
  approved: "openclawId.resetApproved",
  committing: "openclawId.resetApplying",
  publication_pending: "openclawId.resetPending",
  published: "openclawId.resetDone",
  expired: "openclawId.resetExpired",
  cancelled: "openclawId.resetCancelled",
  failed: "openclawId.resetFailed",
} as const;

/** Resets the remote access of this Claw, with the approval of its owner. */
@Component({
  selector: "app-reset-dialog",
  imports: [
    AutomationResetReviewPanel,
    CdsButton,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ResetApprovalView,
    ResetImpactView,
    Spinner,
    TranslatePipe,
  ],
  template: `
    @let state = reset.state();
    @let failure = reset.error();
    @let impact = failure ? null : reset.impact();
    <div class="oc-dialog" [attr.aria-busy]="reset.busy() ? 'true' : null">
      <openclaw-dialog-header
        [title]="'openclawId.resetRemoteAccess' | t"
        (closeRequest)="reset.leave()"
      />
      <div class="oc-dialog__body">
        @if (failure) {
          <app-inline-alert tone="danger">
            {{ "openclawId.resetError" | t }} {{ failure }}
          </app-inline-alert>
        } @else if (impact) {
          <app-reset-impact
            [impact]="impact"
            [consented]="reset.consented()"
            (consentedChange)="reset.consent($event)"
          />
        } @else {
          <strong class="state" role="status">
            @if (waiting()) {
              <app-spinner [size]="16" />
            }
            {{ label() | t }}
          </strong>
          @switch (state) {
            @case ("waiting_keys") {
              <app-reset-approval [status]="reset.status()" />
            }
            @case ("publication_pending") {
              <p>{{ "openclawId.resetClosed" | t }}</p>
            }
            @case ("published") {
              <p>{{ "openclawId.resetEnroll" | t }}</p>
              <app-automation-reset-review />
            }
          }
          @if (reset.status().error; as detail) {
            <p role="alert">{{ detail }}</p>
          }
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button kind="secondary" size="md" (click)="reset.leave()">{{
          "common.close" | t
        }}</cds-button>
        @if (failure) {
          <cds-button size="md" [disabled]="reset.busy()" (click)="reset.check()">{{
            "openclawId.resetCheck" | t
          }}</cds-button>
        } @else {
          @if (reset.canCancel()) {
            <cds-button
              kind="tertiary"
              size="md"
              [disabled]="reset.busy()"
              (click)="reset.cancel()"
              >{{ "openclawId.resetCancel" | t }}</cds-button
            >
          }
          @if (reset.ended()) {
            <cds-button
              kind="tertiary"
              size="md"
              [disabled]="reset.busy()"
              (click)="reset.review()"
              >{{
                (state === "published" ? "openclawId.resetNew" : "common.retry") | t
              }}</cds-button
            >
          }
          @if (impact) {
            <cds-button
              kind="danger"
              size="md"
              [disabled]="reset.busy() || !reset.consented()"
              (click)="reset.begin()"
              >{{ "openclawId.resetStart" | t }}</cds-button
            >
          }
        }
      </openclaw-modal-actions>
    </div>
  `,
  styles: `
    .oc-dialog__body {
      gap: 12px;
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
    }

    .state {
      display: flex;
      gap: 10px;
      align-items: center;
      color: var(--text-strong);
    }

    app-spinner {
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetDialog {
  protected readonly reset = injectDialogState(RemoteAccessReset);
  protected readonly label = computed(() => STATES[this.reset.state()]);
  /** Something happens without the person, here or on the other device. */
  protected readonly waiting = computed(() => !this.reset.ended());

  constructor() {
    inject(ModalDialog).width.set("560px");
    keepDialogFocus(() => {
      const { state, impact, error, busy } = this.reset;
      return [state(), impact(), error(), busy()];
    });
  }
}

/**
 * The dialog of ui/src/components/openclaw-id/reset-dialog.tsx. Resolves to whether the remote
 * access was reset, and to false when the connection ends.
 */
export function showResetDialog(target: ResetTarget): Promise<boolean> {
  let state: RemoteAccessReset | undefined;
  return showOpenClawIdDialog<boolean>({
    label: t("openclawId.resetRemoteAccess"),
    cancelValue: false,
    content: ResetDialog,
    // Escape reports a finished reset too, like the button.
    canCancel: () => {
      state?.leave();
      return true;
    },
    createState: (finish) => (state = new RemoteAccessReset(target, finish)),
  });
}
