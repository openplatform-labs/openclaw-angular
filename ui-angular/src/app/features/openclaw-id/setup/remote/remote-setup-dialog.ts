import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../../shared/carbon/elements/text-input";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalActions } from "../../../../shared/dialogs/modal-actions";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { Button } from "../../../../shared/ui/button";
import { Checkbox } from "../../../../shared/ui/checkbox";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { Spinner } from "../../../../shared/ui/spinner";
import { showOpenClawIdDialog } from "../../account/dialogs/open-dialog";
import { SetupProfileNotice } from "../../account/setup-profile-notice";
import { keepDialogFocus } from "../../people/keep-dialog-focus";
import { RecoveryKit } from "../kit/recovery-kit";
import { ReconnectPeople } from "./reconnect-people";
import { remoteSetupTexts } from "./remote-setup-texts";
import type { RemoteSetupOptions, RemoteSetupOutcome } from "./remote-setup-types";
import { RemoteSetupState } from "./remote-setup.state";
import { UpgradeChanges } from "./upgrade-changes";
import { UpgradeImpact } from "./upgrade-impact";

/** The first setup of the remote access and the upgrade of an older one, one step at a time. */
@Component({
  selector: "app-remote-setup-dialog",
  imports: [
    Button,
    CdsTextInput,
    Checkbox,
    DialogHeader,
    InlineAlert,
    ModalActions,
    ReconnectPeople,
    RecoveryKit,
    SetupProfileNotice,
    Spinner,
    TranslatePipe,
    UpgradeChanges,
    UpgradeImpact,
  ],
  template: `
    @let step = setup.step();
    @let upgrade = setup.upgrade();
    <div
      class="oc-dialog"
      [attr.data-remote-step]="step"
      [attr.aria-busy]="setup.busy() ? 'true' : null"
    >
      <openclaw-dialog-header
        [title]="texts.title() | t"
        [description]="stage()"
        [closeDisabled]="!setup.canClose()"
        (closeRequest)="setup.leave()"
      />
      <div class="oc-dialog__body">
        @if (setup.message(); as message) {
          <app-inline-alert tone="danger">{{ message }}</app-inline-alert>
        }
        @switch (step) {
          @case ("changes") {
            @if (upgrade) {
              <app-upgrade-changes [upgrade]="upgrade" />
            } @else {
              <p>{{ "openclawId.remoteNew" | t }}</p>
            }
          }
          @case ("unsupported") {
            <p>{{ "openclawId.remoteUnsupported" | t }}</p>
          }
          @case ("sign") {
            <p>{{ "openclawId.remoteSign" | t }}</p>
            @if (setup.hostname(); as hostname) {
              <strong>{{ hostname }}</strong>
            }
          }
          @case ("address") {
            @if (!upgrade) {
              <cds-text-input
                [label]="'openclawId.clawName' | t"
                [value]="setup.name()"
                [disabled]="setup.busy()"
                (valueChange)="setup.rename($event)"
              />
            }
            <strong class="checked" role="status">{{
              setup.checked()?.available === false
                ? ("openclawId.nameTaken" | t: { host: setup.hostname() })
                : setup.hostname()
            }}</strong>
          }
          @case ("kit") {
            @if (setup.kit(); as kit) {
              <p>
                {{ (upgrade ? "openclawId.remoteUpgradeSafe" : "openclawId.remoteSafe") | t }}
              </p>
              <app-recovery-kit
                [details]="kit"
                [accountEmail]="kit.owner"
                [saved]="setup.saved()"
                (savedChange)="setup.setSaved($event)"
                (continued)="setup.advance()"
              />
            }
          }
          @case ("confirm") {
            <div class="binding">
              <strong>{{ setup.hostname() }}</strong>
              <code>{{ setup.kitId() }}</code>
            </div>
            <p>{{ "openclawId.remoteCompare" | t }}</p>
            <app-checkbox
              [label]="'openclawId.remoteMatch' | t"
              [checked]="setup.matched()"
              (checkedChange)="setup.setMatched($event)"
            />
            @if (upgrade) {
              <p>{{ "openclawId.remoteFinal" | t }}</p>
              <app-upgrade-impact [impact]="upgrade.impact" />
              @if (setup.members().length) {
                <p>{{ grant() }}</p>
              }
            }
          }
          @case ("expired") {
            <p>{{ "openclawId.remoteExpiredBody" | t }}</p>
            <div class="binding">
              <strong>{{ setup.hostname() }}</strong>
              <code>{{ setup.kitId() }}</code>
            </div>
          }
          @case ("progress") {
            @if (!setup.message()) {
              <p class="progress" role="status">
                <app-spinner [size]="16" />
                {{ texts.progress() | t }}
              </p>
            }
            @if (upgrade) {
              <p>{{ "openclawId.remoteDuring" | t }}</p>
            }
          }
          @case ("people") {
            @if (setup.peopleError()) {
              <app-inline-alert tone="danger">
                {{ "openclawId.remoteLiveError" | t }}
                <button
                  appButton
                  data-alert-action
                  type="button"
                  kind="tertiary"
                  (click)="setup.readPeople()"
                >
                  {{ "common.retry" | t }}
                </button>
              </app-inline-alert>
            }
            <app-reconnect-people />
            <p class="muted">{{ "openclawId.remoteReturn" | t }}</p>
          }
          @case ("done") {
            <strong>{{ setup.hostname() }}</strong>
            @if (setup.profile(); as notice) {
              <app-setup-profile-notice
                [notice]="notice"
                [client]="setup.options.client"
                [active]="setup.current"
                (noticeChange)="setup.setProfile($event)"
              />
            }
          }
        }
      </div>
      <openclaw-modal-actions class="oc-dialog__footer">
        @if (step !== "done" && step !== "unsupported") {
          <button
            appButton
            type="button"
            size="md"
            [kind]="setup.incomplete() ? 'primary' : 'secondary'"
            [disabled]="!setup.canClose()"
            (click)="setup.leave()"
          >
            {{ texts.dismissal() | t }}
          </button>
        }
        @if (setup.canRecover()) {
          <button
            appButton
            type="button"
            size="md"
            kind="tertiary"
            [disabled]="setup.busy()"
            (click)="setup.recover()"
          >
            {{ "openclawId.remoteCancelSignIn" | t }}
          </button>
        }
        <button
          appButton
          class="advance"
          size="md"
          [kind]="setup.incomplete() ? 'secondary' : 'primary'"
          [type]="step === 'kit' ? 'submit' : 'button'"
          [attr.form]="step === 'kit' ? 'openclaw-recovery-kit' : null"
          [disabled]="!setup.canAdvance()"
          (click)="step === 'kit' || advance()"
        >
          {{ texts.action() | t }}
        </button>
      </openclaw-modal-actions>
    </div>
  `,
  styles: `
    .oc-dialog__body {
      gap: 16px;
      overflow-wrap: anywhere;
    }

    p {
      margin: 0;
    }

    strong {
      color: var(--text-strong);
    }

    .checked {
      min-height: 1.5em;
    }

    .muted {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .binding {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 18px;
      align-items: center;
      justify-content: space-between;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-accent);

      code {
        color: var(--text-strong);
        font-family: var(--mono);
        font-size: 1.12em;
        letter-spacing: 0.055em;
      }
    }

    .progress {
      display: flex;
      gap: 10px;
      align-items: center;
    }

    app-spinner {
      color: var(--muted);
    }
  `,
  host: { class: "remote-setup" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemoteSetupDialog {
  protected readonly setup = injectDialogState(RemoteSetupState);
  protected readonly texts = remoteSetupTexts(this.setup);
  protected readonly stage = computed(() => {
    const stage = this.texts.stage();
    return stage === null ? "" : t("openclawId.remoteSteps", { step: String(stage) });
  });
  /** Who is invited back with which role, for the last look before the upgrade. */
  protected readonly grant = computed(() => {
    const selected = this.setup.selected();
    return selected.length
      ? t("openclawId.remoteGrantSummary", {
          members: selected.map(({ label, role }) => `${label} · ${role}`).join(", "),
        })
      : t("openclawId.remoteNoGrant");
  });

  constructor() {
    inject(ModalDialog).width.set("736px");
    keepDialogFocus(() => [this.setup.step(), this.setup.busy()]);
  }

  protected advance(): void {
    if (this.setup.canAdvance()) {
      void this.setup.advance();
    }
  }
}

/**
 * The dialog of ui/src/components/openclaw-id/remote-setup-dialog.tsx. Resolves to true when the
 * setup came to its end, and to the address of a request when the person goes on in Access.
 */
export function showRemoteSetupDialog(
  options: RemoteSetupOptions,
  services?: ConstructorParameters<typeof RemoteSetupState>[2],
): Promise<RemoteSetupOutcome> {
  let setup: RemoteSetupState | undefined;
  let title: () => string = () => "openclawId.remoteSetup";
  return showOpenClawIdDialog<RemoteSetupOutcome>({
    label: () => t(title()),
    cancelValue: false,
    // An attempt has to be cancelled at the Gateway first. The state closes the dialog itself.
    canCancel: () => {
      setup?.leave();
      return false;
    },
    content: RemoteSetupDialog,
    createState: (finish) => {
      setup = new RemoteSetupState(options, finish, services);
      title = remoteSetupTexts(setup).title;
      return setup;
    },
  });
}
