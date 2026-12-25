import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import launch from "@carbon/icons/es/launch/16.js";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { DIALOG_REF } from "../../../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { Button } from "../../../../shared/ui/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { Spinner } from "../../../../shared/ui/spinner";
import { keepDialogFocus } from "../../people/keep-dialog-focus";
import { OpenClawIdErrorMessage } from "../dialogs/error-message";
import { showOpenClawIdDialog } from "../dialogs/open-dialog";
import { OpenClawIdCode } from "../dialogs/verification-code";
import { DeviceSignIn, type DeviceSignInRequest, type DeviceSignInResult } from "./device-sign-in";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

/** The code to confirm at OpenClaw ID, and the way there. */
@Component({
  selector: "app-device-sign-in-dialog",
  imports: [
    Button,
    CdsButton,
    DialogHeader,
    InlineAlert,
    ModalActions,
    OpenClawIdCode,
    OpenClawIdErrorMessage,
    Spinner,
    TranslatePipe,
  ],
  template: `
    <div class="oc-dialog">
      <openclaw-dialog-header
        [title]="'openclawId.deviceSignInTitle' | t"
        (closeRequest)="dialog.cancel()"
      />
      <div class="oc-dialog__body">
        @if (state.error(); as error) {
          <app-inline-alert tone="danger">
            <app-openclaw-id-error [error]="error" />
          </app-inline-alert>
        } @else {
          <p>{{ "openclawId.deviceSignInBody" | t }}</p>
          <app-openclaw-id-code [code]="state.code()" />
          <p class="waiting" role="status">
            @if (state.code()) {
              <app-spinner [size]="16" />
              {{ "openclawId.deviceSignInWaiting" | t }}
            }
          </p>
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        <cds-button kind="secondary" size="md" (click)="dialog.cancel()">{{
          (state.error() ? "common.close" : "common.cancel") | t
        }}</cds-button>
        @if (!state.error()) {
          @if (state.url(); as url) {
            <!-- The person confirms in the browser of the system, where they are signed in. -->
            <a
              appButton
              data-link-reader-external
              data-modal-primary-focus
              size="md"
              target="_blank"
              rel="noopener noreferrer"
              [href]="url"
              [icon]="launch"
              >{{ "openclawId.deviceSignInOpen" | t }}</a
            >
          } @else {
            <button appButton disabled type="button" size="md" [icon]="launch">
              {{ "openclawId.deviceSignInOpen" | t }}
            </button>
          }
        }
      </openclaw-modal-actions>
    </div>
  `,
  styles: `
    p {
      margin: 0;
      color: var(--muted);
    }

    /* Keeps its line, so that the dialog does not grow when the code arrives. */
    .waiting {
      display: flex;
      gap: 10px;
      align-items: center;
      min-height: 1lh;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceSignInDialog {
  protected readonly dialog = inject(DIALOG_REF);
  protected readonly state = injectDialogState(DeviceSignIn);
  protected readonly launch = launch;

  constructor() {
    inject(ModalDialog).width.set("452px");
    keepDialogFocus(() => [this.state.url(), this.state.error()]);
  }
}

/**
 * Substitute for ui/src/components/openclaw-id/device-sign-in-dialog.tsx. Resolves to null when the
 * person or `signal` ends it. Without a `signal` it needs the feature to be on in the sidebar.
 */
export function showDeviceSignInDialog({
  signal,
  ...request
}: DeviceSignInRequest & { readonly signal?: AbortSignal }): Promise<DeviceSignInResult | null> {
  return showOpenClawIdDialog<DeviceSignInResult | null>({
    label: t("openclawId.deviceSignInTitle"),
    signal,
    cancelValue: null,
    content: DeviceSignInDialog,
    createState: (finish) => new DeviceSignIn(request, finish),
  });
}
