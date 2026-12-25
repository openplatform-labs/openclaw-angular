import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { resolveControlUiPaths } from "@ui/app/browser.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import type { OwnerApprovalRequest } from "@ui/lib/openclaw-id/owner-approval.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { accessPageHref } from "@ui/pages/access/access-location.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { CdsNumberInput } from "../../../shared/carbon/elements/number-input";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { Button } from "../../../shared/ui/button";
import { OpenClawIdCode } from "../account/dialogs/verification-code";
import { InputAttributes } from "./input-attributes";
import { OwnerApprovalState } from "./owner-approval.state";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

const DAY_SECONDS = 86_400;
const MAX_DAYS = 3650;

/**
 * One device that asks for access. An owner compares the numbers of both screens. For a member the
 * number is never shown here: the owner types what the member reads out.
 */
@Component({
  selector: "app-owner-approval-request",
  imports: [
    Button,
    CdsButton,
    CdsNumberInput,
    CdsTextInput,
    InputAttributes,
    ModalActions,
    OpenClawIdCode,
    TranslatePipe,
  ],
  template: `
    @let current = request();
    <strong class="browser">{{ current.label }}</strong>
    @if (current.member; as member) {
      <p>
        {{ "openclawId.approvalMemberClaim" | t: { member: member.name } }}<br />
        {{ "openclawId.approvalMemberRequest" | t }}
        @if (member.email && member.email !== member.name) {
          <br />{{ member.email }}
        }
        @if (member.location; as location) {
          <br />{{ "openclawId.approvalReportedLocation" | t: { location } }}
        }
      </p>
    }
    @if (!current.error && !current.expired) {
      <p>
        {{
          current.member
            ? ("openclawId.approvalMemberCompare" | t: { member: current.member.name })
            : ("openclawId.approvalCompare" | t)
        }}
      </p>
      @if (tools(); as surface) {
        <p>
          {{ "openclawId.approvalRunsTools" | t: { device: current.label, claw: claw(), surface } }}
        </p>
      }
    }
    @if (current.expired && !current.uncertain) {
      <p>{{ "openclawId.errorApprovalExpired" | t }}</p>
    }
    @if (!current.member && (current.code || !inactive())) {
      <app-openclaw-id-code [code]="shownCode()" [class.inactive]="inactive()">{{
        "openclawId.approvalWaiting" | t
      }}</app-openclaw-id-code>
    }
    @if (!inactive()) {
      @if (current.member) {
        <cds-text-input
          autocomplete="off"
          [maxCount]="6"
          [appInputAttributes]="numeric"
          [label]="'openclawId.approvalMemberCode' | t"
          [value]="comparedCode()"
          [disabled]="current.busy"
          (valueChange)="comparedCode.set($event)"
        />
      } @else {
        <cds-number-input
          allowEmpty
          hideSteppers
          min="1"
          [max]="maxDays"
          [label]="'openclawId.regenExpiry' | t"
          [helperText]="'openclawId.regenExpiryHint' | t"
          [invalid]="!validDays()"
          [value]="days()"
          [disabled]="current.busy"
          (valueChange)="days.set($event)"
        />
      }
      <openclaw-modal-actions>
        <cds-button kind="secondary" size="md" [disabled]="current.busy" (click)="deny()">{{
          (current.member ? "openclawId.approvalMemberDeny" : "openclawId.approvalDeny") | t
        }}</cds-button>
        <cds-button size="md" [disabled]="!canApprove()" (click)="approve()">{{
          (current.member ? "openclawId.approvalMemberApprove" : "openclawId.approvalApprove") | t
        }}</cds-button>
      </openclaw-modal-actions>
    }
    @if (current.uncertain) {
      <openclaw-modal-actions>
        @if (memberDevicesHref(); as href) {
          <a appButton size="md" [href]="href" (click)="follow($event)">{{
            "openclawId.approvalMemberDevices" | t
          }}</a>
        } @else {
          <cds-button size="md" (click)="approvals.openDevices()">{{
            "openclawId.yourDevices" | t
          }}</cds-button>
        }
      </openclaw-modal-actions>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 14px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
      color: var(--muted);
    }

    .browser {
      color: var(--text-strong);
      font-weight: 500;
    }

    /* They end the request. Another one may follow. */
    openclaw-modal-actions {
      position: static;
      padding-block: 0;
    }

    app-openclaw-id-code {
      transition: opacity 0.25s;

      &.inactive {
        opacity: 0.42;
        text-decoration: line-through;
        text-decoration-thickness: 2px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      app-openclaw-id-code {
        transition: none;
      }
    }
  `,
  host: { role: "group", "[attr.aria-label]": "request().label" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerApprovalRequestView {
  readonly request = input.required<OwnerApprovalRequest>();
  /** The name of the Claw in the sentences. */
  readonly claw = input.required<string>();

  protected readonly approvals = inject(OwnerApprovalState);
  protected readonly numeric = { inputmode: "numeric" };
  protected readonly maxDays = String(MAX_DAYS);
  protected readonly days = signal("");
  protected readonly comparedCode = signal("");
  protected readonly inactive = computed(() => {
    const { expired, uncertain } = this.request();
    return Boolean(expired || uncertain);
  });
  protected readonly shownCode = computed(() =>
    this.request().code?.replace(/^(\d{3})(\d{3})$/, "$1 $2"),
  );
  protected readonly tools = computed(() => {
    const { tools } = this.request();
    return (
      tools &&
      ([...new Set([...tools.caps, ...tools.commands])].join(", ") ||
        t("openclawId.approvalNoTools"))
    );
  });
  /** No days: the access does not end by itself. */
  private readonly duration = computed(() => {
    const days = this.days().trim();
    return days ? Number(days) : null;
  });
  protected readonly validDays = computed(() => {
    const days = this.duration();
    return days === null || (Number.isSafeInteger(days) && days > 0 && days <= MAX_DAYS);
  });
  protected readonly canApprove = computed(() => {
    const { busy, code, member } = this.request();
    return (
      !busy &&
      Boolean(code) &&
      this.validDays() &&
      (member === undefined || this.comparedCode() === code)
    );
  });
  protected readonly memberDevicesHref = computed(() => {
    const { memberDevice } = this.request();
    return (
      memberDevice &&
      accessPageHref(resolveControlUiPaths(window.location.pathname)[0], {
        member: memberDevice.accountId,
        device: memberDevice.peerKey,
      })
    );
  });

  protected deny(): void {
    void this.approvals.decide(this.request().id, false);
  }

  protected approve(): void {
    if (!this.canApprove()) {
      return;
    }
    const days = this.duration();
    void this.approvals.decide(
      this.request().id,
      true,
      days === null ? null : Math.floor(Date.now() / 1000) + days * DAY_SECONDS,
      this.comparedCode(),
    );
  }

  /** The link opens the page Access in this tab, so the dialog makes way for it. */
  protected follow(event: MouseEvent): void {
    if (shouldHandleNavigationClick(event)) {
      this.approvals.leave();
    }
  }
}
