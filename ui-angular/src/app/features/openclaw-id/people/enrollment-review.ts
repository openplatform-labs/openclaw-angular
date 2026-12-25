import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { Checkbox } from "../../../shared/ui/checkbox";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Spinner } from "../../../shared/ui/spinner";
import { OpenClawIdCode } from "../account/dialogs/verification-code";
import type { EnrollmentReviewState } from "./enrollment-review.state";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

const STEPS = {
  loading: "common.loading",
  empty: "openclawId.enrollmentEmpty",
  approved: "openclawId.enrollmentApproved",
  denied: "openclawId.enrollmentDenied",
  readError: "openclawId.enrollmentReadError",
  approvalError: "openclawId.enrollmentApprovalError",
  waitingForDevice: "openclawId.enrollmentWaitingForDevice",
  expired: "openclawId.errorApprovalExpired",
} as const;

/** The device that waits for approval, with the code to compare. Its buttons are beside it. */
@Component({
  selector: "app-enrollment-review",
  imports: [Checkbox, InlineAlert, OpenClawIdCode, Spinner, TranslatePipe],
  template: `
    @let state = review();
    @if (state.device(); as device) {
      @if (state.approveAgain()) {
        <app-inline-alert tone="warning">{{
          "openclawId.enrollmentApproveAgain" | t
        }}</app-inline-alert>
      }
      <strong>{{
        device.role === "member"
          ? ("openclawId.enrollmentMemberScope" | t: { account: device.accountId ?? "" })
          : ("openclawId.enrollmentScope" | t)
      }}</strong>
      <p>
        {{
          (device.role === "member"
            ? "openclawId.enrollmentMemberCompare"
            : "openclawId.enrollmentCompare"
          ) | t
        }}
      </p>
      <app-openclaw-id-code dir="ltr" [code]="device.code" />
      <span class="muted">{{ "openclawId.resetExpires" | t: { time: expires() } }}</span>
      <app-checkbox
        [label]="'openclawId.enrollmentConfirm' | t"
        [checked]="state.confirmed()"
        (checkedChange)="state.confirm($event)"
      />
    } @else if (state.failed()) {
      <app-inline-alert tone="danger">{{ message() }}</app-inline-alert>
    } @else {
      <p class="step" role="status">
        @if (state.busy()) {
          <app-spinner [size]="16" />
        }
        {{ message() }}
      </p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
    }

    strong {
      color: var(--text-strong);
    }

    .muted {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .step {
      display: flex;
      gap: 10px;
      align-items: center;
    }

    app-spinner {
      color: var(--muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrollmentReview {
  readonly review = input.required<EnrollmentReviewState>();
  /** Replaces the sentence for "no device is waiting". */
  readonly emptyMessage = input("");

  protected readonly message = computed(() => {
    const step = this.review().step();
    return (step === "empty" && this.emptyMessage()) || (step ? t(STEPS[step]) : "");
  });
  protected readonly expires = computed(() => {
    const device = this.review().device();
    return device ? new Date(device.expiresAtMs).toLocaleTimeString() : "";
  });
}

/** The buttons of a review. They stand in `openclaw-modal-actions`. */
@Component({
  selector: "app-enrollment-actions",
  imports: [CdsButton, TranslatePipe],
  template: `
    @let state = review();
    @let device = state.device();
    @if (state.step() !== "approved") {
      <cds-button
        [kind]="device ? 'tertiary' : 'secondary'"
        size="md"
        [disabled]="state.busy()"
        (click)="refresh()"
        >{{ "common.refresh" | t }}</cds-button
      >
    }
    @if (device) {
      <cds-button kind="danger-tertiary" size="md" (click)="state.deny(device)">{{
        "openclawId.enrollmentDeny" | t
      }}</cds-button>
      <cds-button size="md" [disabled]="!state.confirmed()" (click)="state.approve(device)">{{
        "openclawId.enrollmentApprove" | t
      }}</cds-button>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnrollmentActions {
  readonly review = input.required<EnrollmentReviewState>();
  /** The person asked for the current state. */
  readonly refreshed = output();

  protected refresh(): void {
    this.refreshed.emit();
    void this.review().refresh();
  }
}
