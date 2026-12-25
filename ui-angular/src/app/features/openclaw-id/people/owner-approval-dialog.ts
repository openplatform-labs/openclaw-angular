import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  viewChild,
} from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import type { OwnerApproval } from "@ui/lib/openclaw-id/owner-approval.ts";
import { ownerApprovalFor } from "@ui/lib/openclaw-id/owner-approval-lifetime.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../shared/session-actions/views/dialogs/dialog-state";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { OpenClawIdErrorMessage } from "../account/dialogs/error-message";
import { showOpenClawIdDialog } from "../account/dialogs/open-dialog";
import { keepDialogFocus } from "./keep-dialog-focus";
import { OwnerApprovalRequestView } from "./owner-approval-request";
import { OwnerApprovalState } from "./owner-approval.state";
import { OwnerDialogMotion } from "./owner-dialog-motion";

/** The devices that ask this owner for access. New requests appear while it is open. */
@Component({
  selector: "app-owner-approval-dialog",
  imports: [
    CdsButton,
    DialogHeader,
    InlineAlert,
    OpenClawIdErrorMessage,
    OwnerApprovalRequestView,
    TranslatePipe,
  ],
  template: `
    <div #card class="oc-dialog">
      <openclaw-dialog-header [title]="title()" (closeRequest)="approvals.leave()" />
      <div class="oc-dialog__body">
        @if (!approvals.available) {
          <app-inline-alert tone="info">{{
            "openclawId.approvalRequiresKey" | t
          }}</app-inline-alert>
        }
        @if (approvals.error(); as error) {
          <app-inline-alert tone="danger">
            <app-openclaw-id-error [error]="error" />
            @if (approvals.canRetry()) {
              <cds-button data-alert-action size="sm" kind="tertiary" (click)="approvals.retry()">{{
                "common.retry" | t
              }}</cds-button>
            }
          </app-inline-alert>
        }
        @if (approvals.empty()) {
          <p role="status">{{ "openclawId.approvalEmpty" | t }}</p>
        }
        @for (request of approvals.requests(); track request.id) {
          <app-owner-approval-request [request]="request" [claw]="claw()" />
        }
      </div>
    </div>
  `,
  styles: `
    .oc-dialog > .oc-dialog__body {
      gap: 20px;
      padding-block-end: var(--overlay-modal-padding);
    }

    app-owner-approval-request + app-owner-approval-request {
      padding-block-start: 20px;
      border-block-start: 1px solid var(--border);
    }

    p {
      margin: 0;
      color: var(--muted);
    }
  `,
  providers: [
    OwnerDialogMotion,
    { provide: OwnerApprovalState, useFactory: () => injectDialogState(OwnerApprovalState) },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerApprovalDialog {
  protected readonly approvals = inject(OwnerApprovalState);
  protected readonly title = computed(() => {
    const hostname = this.approvals.hostname();
    return hostname
      ? t("openclawId.approveNewDeviceFor", { claw: clawNameFromHostname(hostname) })
      : t("openclawId.approveNewDevice");
  });
  protected readonly claw = computed(
    () => clawNameFromHostname(this.approvals.hostname()) || t("openclawId.yourClaw"),
  );
  private readonly card = viewChild.required<ElementRef<HTMLElement>>("card");

  constructor() {
    inject(ModalDialog).width.set("452px");
    keepDialogFocus(() => this.approvals.requests());
    const motion = inject(OwnerDialogMotion);
    afterNextRender(() => motion.start(this.card().nativeElement));
  }
}

/** Without an `owner`, this browser has no key to approve with. The dialog then says what helps. */
export function openOwnerApproval(
  owner: OwnerApproval | undefined,
  onDevices: () => void,
): Promise<void> {
  return showOpenClawIdDialog<undefined>({
    label: t("openclawId.approveNewDevice"),
    cancelValue: undefined,
    content: OwnerApprovalDialog,
    createState: (finish) => new OwnerApprovalState(owner, finish, onDevices),
  });
}

/** Substitute for ui/src/components/openclaw-id/owner-approval-dialog.tsx. */
export function showOwnerApprovalDialog({
  client,
  onDevices,
}: {
  readonly client: GatewayBrowserClient;
  /** Shows the list of owner devices, which tells the outcome of an unconfirmed approval. */
  readonly onDevices: () => void;
}): Promise<void> {
  return openOwnerApproval(ownerApprovalFor(client), onDevices);
}
