import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import renew from "@carbon/icons/es/renew/16.js";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { formatTimeMs } from "@ui/lib/format.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ConnectMachineSetupState } from "@ui/pages/new-session/connect-machine-dialog.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ConnectCommand } from "../../../shell/login/connect-command";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type ConnectMachineDialogOptions = ReturnType<ConnectMachineSetupState["view"]>;

/**
 * The command that connects another computer. It holds a code that works once: the owner of the
 * state forgets it when the dialog closes, and nothing here keeps a copy.
 */
@Component({
  selector: "app-connect-machine-dialog",
  imports: [
    Button,
    ConnectCommand,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ModalDialog,
    TranslatePipe,
  ],
  template: `
    @let view = params();
    @if (view.open) {
      <openclaw-modal-dialog
        class="connect-machine-dialog"
        [label]="'newSession.connectMachineTitle' | t"
        [description]="hasCommand() ? ('newSession.connectMachineDescription' | t) : ''"
        (modalCancel)="view.onClose()"
      >
        <section class="oc-dialog">
          <openclaw-dialog-header
            [title]="'newSession.connectMachineTitle' | t"
            [description]="hasCommand() ? ('newSession.connectMachineDescription' | t) : ''"
            (closeRequest)="view.onClose()"
          />
          <div class="oc-dialog__body connect-machine-dialog__body">
            @if (view.loading && !view.setup?.command) {
              <p class="connect-machine-dialog__status" role="status">
                {{ "newSession.connectMachineGenerating" | t }}
              </p>
            }
            @if (view.error; as error) {
              <app-inline-alert tone="danger" role="alert">
                @if (view.gatewayConnected && error.kind === "request") {
                  <p>{{ "newSession.connectMachineFailed" | t }}</p>
                }
                <p>{{ error.message }}</p>
              </app-inline-alert>
            }
            @if (view.setup; as setup) {
              <app-connect-command [command]="setup.command" />
              <p class="connect-machine-dialog__hint">
                {{ "newSession.connectMachineTeamHint" | t }}
              </p>
              <p class="connect-machine-dialog__hint">
                {{ "newSession.connectMachineInstalled" | t }}
                <code translate="no">{{ setup.installedCommand }}</code>
              </p>
              @if (setup.versionNote; as note) {
                <p class="connect-machine-dialog__hint">{{ note }}</p>
              }
              <details>
                <summary>{{ "newSession.connectMachineCommandOnly" | t }}</summary>
                <app-connect-command [command]="setup.serviceCommand" />
              </details>
              <p class="connect-machine-dialog__hint">
                @if (expiresAt(); as time) {
                  {{ "newSession.connectMachineSingleUseExpires" | t: { time } }}
                } @else {
                  {{ "newSession.connectMachineSingleUse" | t }}
                }
              </p>
            }
          </div>
          <openclaw-modal-actions class="oc-dialog__footer connect-machine-dialog__actions">
            @if (view.gatewayConnected && (view.setup?.command || view.error)) {
              <button
                appButton
                type="button"
                kind="secondary"
                [icon]="renew"
                [disabled]="view.loading"
                (click)="view.onRefresh()"
              >
                {{
                  (view.loading
                    ? "newSession.connectMachineRefreshing"
                    : "newSession.connectMachineFreshCode"
                  ) | t
                }}
              </button>
            }
            <button appButton type="button" kind="ghost" (click)="view.onManageDevices()">
              {{ "newSession.connectMachineManageDevices" | t }}
            </button>
          </openclaw-modal-actions>
        </section>
      </openclaw-modal-dialog>
    }
  `,
  styleUrl: "./styles/connect-machine-dialog.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectMachineDialog {
  readonly params = input.required<ConnectMachineDialogOptions>();

  protected readonly renew = renew;
  protected readonly hasCommand = computed(() => Boolean(this.params().setup?.command.trim()));
  protected readonly expiresAt = computed(() => {
    const expiresAtMs = this.params().setup?.expiresAtMs;
    return expiresAtMs ? formatTimeMs(expiresAtMs, { hour: "numeric", minute: "2-digit" }, "") : "";
  });
}
