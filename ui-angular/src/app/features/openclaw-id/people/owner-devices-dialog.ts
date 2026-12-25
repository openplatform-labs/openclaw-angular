import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  signal,
  viewChild,
  viewChildren,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../shared/session-actions/views/dialogs/dialog-state";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Spinner } from "../../../shared/ui/spinner";
import { OpenClawIdErrorMessage } from "../account/dialogs/error-message";
import { showOpenClawIdDialog } from "../account/dialogs/open-dialog";
import { showOwnerApprovalDialog } from "./owner-approval-dialog";
import { keepDialogFocus } from "./keep-dialog-focus";
import { OwnerDeviceRow } from "./owner-device-row";
import { OwnerDevicesState } from "./owner-devices.state";
import { MotionSection, OwnerDialogMotion } from "./owner-dialog-motion";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

/** The page of the loader where an owner who comes through the remote access approves a device. */
const LOADER_APPROVAL_HREF = "/_loader/?stay=1&view=approve";

let instances = 0;

@Component({
  selector: "app-owner-devices-dialog",
  imports: [
    Button,
    CdsButton,
    DialogHeader,
    IconDirective,
    InlineAlert,
    ModalActions,
    MotionSection,
    OpenClawIdErrorMessage,
    OwnerDeviceRow,
    Spinner,
    TranslatePipe,
  ],
  template: `
    <div #card class="oc-dialog openclaw-id-devices">
      <openclaw-dialog-header
        [title]="'openclawId.yourDevices' | t"
        [description]="'openclawId.yourDevicesBody' | t"
        (closeRequest)="state.leave()"
      />
      <div class="oc-dialog__body">
        @if (state.error(); as error) {
          <app-inline-alert tone="danger">
            <app-openclaw-id-error [error]="error" />
          </app-inline-alert>
        } @else if (!state.loaded()) {
          <p class="loading" role="status">
            <app-spinner [size]="16" />
            {{ "common.loading" | t }}
          </p>
        }
        <div
          class="list"
          role="list"
          tabindex="0"
          [hidden]="state.devices().length === 0"
          [attr.aria-label]="'openclawId.yourDevices' | t"
        >
          @for (entry of state.devices(); track entry.device.devicePub) {
            <app-owner-device-row [entry]="entry" />
          }
        </div>
        <div appMotionSection class="security" [id]="securityId" [hidden]="!securityOpen()">
          @if (state.ownerFingerprint(); as fingerprint) {
            <dl>
              <dt>{{ "openclawId.kitOwnerFingerprint" | t }}</dt>
              <dd>{{ fingerprint }}</dd>
            </dl>
            <p>{{ "openclawId.recoveryKitLine" | t }}</p>
          }
        </div>
      </div>
      <div class="footer">
        @if (state.ownerFingerprint()) {
          <button
            type="button"
            class="disclosure"
            [attr.aria-expanded]="securityOpen()"
            [attr.aria-controls]="securityId"
            (click)="securityOpen.set(!securityOpen())"
          >
            {{ "openclawId.securityDetails" | t }}
            <svg [appIcon]="chevron"></svg>
          </button>
        }
        @if (state.remoteOwner() || state.canApprove()) {
          <openclaw-modal-actions>
            @if (state.remoteOwner()) {
              <a appButton size="md" [href]="loaderHref">{{ "openclawId.approveNewDevice" | t }}</a>
            } @else {
              <cds-button size="md" (click)="state.approveNewDevice()">{{
                "openclawId.approveNewDevice" | t
              }}</cds-button>
            }
          </openclaw-modal-actions>
        }
      </div>
    </div>
  `,
  // The list and the disclosure of ui/src/components/openclaw-id/owner-devices-dialog.css.
  styles: `
    p,
    dl,
    dd {
      margin: 0;
    }

    .loading {
      display: flex;
      gap: 10px;
      align-items: center;
      color: var(--muted);
    }

    .list {
      max-height: min(46vh, 404px);
      padding: 6px;
      border-radius: 16px;
      background: color-mix(in srgb, var(--text) 2.5%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 7%, transparent);
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;

      &[hidden] {
        display: none;
      }
    }

    /* Hidden, but still measurable for the animation. */
    .security {
      display: grid;
      gap: 4px;
      min-width: 0;
      padding-inline: 4px;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);

      &[hidden] {
        height: 0;
        margin-block-start: calc(-1 * var(--space-3));
        overflow: hidden;
        visibility: hidden;
      }
    }

    dl {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 10px;
      align-items: baseline;
    }

    dd {
      color: var(--text-strong);
      font-family: var(--mono);
      overflow-wrap: anywhere;
      user-select: text;
    }

    .footer {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 20px;
      align-items: center;
      min-height: var(--overlay-modal-padding);
      padding: var(--space-3) var(--overlay-modal-padding) var(--overlay-modal-padding);
    }

    openclaw-modal-actions {
      flex: 1 1 auto;
    }

    .disclosure {
      display: inline-flex;
      gap: 5px;
      align-items: center;
      min-height: 32px;
      margin-inline-start: -8px;
      padding: 0 8px;
      border: 0;
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: var(--control-ui-text-sm);

      &:hover {
        background: color-mix(in srgb, var(--text) 5%, transparent);
        color: var(--text-strong);
      }

      svg {
        transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
      }

      &[aria-expanded="true"] svg {
        transform: rotate(180deg);
      }
    }

    @media (forced-colors: active) {
      .list {
        border: 1px solid CanvasText;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .disclosure svg {
        transition: none;
      }
    }
  `,
  providers: [
    OwnerDialogMotion,
    { provide: OwnerDevicesState, useFactory: () => injectDialogState(OwnerDevicesState) },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerDevicesDialog {
  protected readonly state = inject(OwnerDevicesState);
  protected readonly chevron = chevronDown;
  protected readonly loaderHref = LOADER_APPROVAL_HREF;
  protected readonly securityId = `openclaw-id-security-${(instances += 1)}`;
  protected readonly securityOpen = signal(false);
  private readonly card = viewChild.required<ElementRef<HTMLElement>>("card");
  private readonly rows = viewChildren(OwnerDeviceRow);

  constructor() {
    inject(ModalDialog).width.set("560px");
    keepDialogFocus(() => [this.state.devices(), this.state.busy()]);
    const motion = inject(OwnerDialogMotion);
    afterNextRender(() => motion.start(this.card().nativeElement));
    this.state.collapse = async (devicePubs) => {
      const gone = this.rows().filter((row) => devicePubs.includes(row.entry().device.devicePub));
      await motion.collapse(gone.map((row) => row.element));
    };
  }
}

/** Substitute for ui/src/components/openclaw-id/owner-devices-dialog.tsx. */
export function showOwnerDevicesDialog(params: {
  readonly client: GatewayBrowserClient;
}): Promise<void> {
  const { client } = params;
  const approveDevice = () =>
    void showOwnerApprovalDialog({
      client,
      onDevices: () => void showOwnerDevicesDialog(params),
    });
  return showOpenClawIdDialog<undefined>({
    label: t("openclawId.yourDevices"),
    description: t("openclawId.yourDevicesBody"),
    cancelValue: undefined,
    content: OwnerDevicesDialog,
    createState: (finish) => new OwnerDevicesState(client, finish, approveDevice),
  });
}
