import {
  ChangeDetectionStrategy,
  Component,
  input,
  linkedSignal,
  output,
  ViewEncapsulation,
} from "@angular/core";
import password from "@carbon/icons/es/password/16.js";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { ModalActions } from "../../../shared/dialogs/modal-actions";
import { LearnMoreLink } from "../../../shared/settings-kit/links";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SSH_HELP_URL, type SshMachine } from "../state/ssh-machines";

registerEnglishCatalog(registerDevicesEnglish);

let instances = 0;

/**
 * The body and the footer of a dialog that adds or changes an SSH machine. It saves nothing itself,
 * and what was typed stays after a failure and while the form is hidden.
 *
 * Native fields: the browser says in its own language what is missing, and `autocapitalize` does
 * not reach the field in a Carbon element.
 */
@Component({
  selector: "app-ssh-machine-form",
  imports: [CdsButton, IconDirective, InlineAlert, LearnMoreLink, ModalActions, TranslatePipe],
  template: `
    <div class="oc-dialog__body">
      <form
        #form
        class="ssh-machine-form"
        (submit)="submit($event, host.value, port.valueAsNumber, user.value)"
      >
        <label class="ssh-machine-field">
          <span>{{ "devices.ssh.name" | t }}</span>
          <input
            #nameField
            class="settings-input"
            name="name"
            autocomplete="off"
            required
            maxlength="48"
            [attr.aria-label]="'devices.ssh.name' | t"
            [attr.aria-describedby]="id + '-example'"
            [disabled]="busy()"
            [value]="name()"
            (input)="name.set(nameField.value)"
          />
          <small [id]="id + '-example'">{{
            "devices.ssh.example" | t: { name: name().trim() || "Lab" }
          }}</small>
        </label>
        <div class="ssh-machine-address">
          <label class="ssh-machine-field">
            <span>{{ "devices.ssh.host" | t }}</span>
            <input
              #host
              class="settings-input"
              name="host"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              required
              [disabled]="busy()"
              [value]="machine()?.host ?? ''"
            />
          </label>
          <label class="ssh-machine-field">
            <span>{{ "devices.ssh.port" | t }}</span>
            <input
              #port
              class="settings-input"
              name="port"
              type="number"
              min="1"
              max="65535"
              required
              [disabled]="busy()"
              [value]="machine()?.port ?? 22"
            />
          </label>
        </div>
        <label class="ssh-machine-field">
          <span>{{ "devices.ssh.user" | t }}</span>
          <input
            #user
            class="settings-input"
            name="user"
            autocomplete="off"
            autocapitalize="none"
            spellcheck="false"
            required
            [disabled]="busy()"
            [value]="machine()?.user ?? ''"
          />
        </label>
        @if (error(); as error) {
          <app-inline-alert tone="danger">
            {{ error }} <app-learn-more-link [url]="helpUrl" />
          </app-inline-alert>
        } @else {
          <div class="ssh-machine-note">
            <svg [appIcon]="keyIcon"></svg>
            {{ "devices.ssh.keyHint" | t }}
          </div>
        }
        <!-- Lets Enter submit. The visible button is a Carbon element, which cannot. -->
        <button type="submit" hidden [disabled]="busy() || !canSave()"></button>
      </form>
    </div>
    <openclaw-modal-actions class="oc-dialog__footer">
      <cds-button
        size="md"
        kind="secondary"
        data-ssh-action="cancel"
        [disabled]="busy()"
        (click)="dismissed.emit()"
        >{{ "common.cancel" | t }}</cds-button
      >
      <cds-button
        size="md"
        data-ssh-action="save"
        [disabled]="busy() || !canSave()"
        (click)="form.requestSubmit()"
        >{{
          (busy() ? "devices.ssh.checking" : machine() ? "common.save" : "devices.ssh.save") | t
        }}</cds-button
      >
    </openclaw-modal-actions>
  `,
  styleUrls: ["../../../shared/config-form/styles/field.css", "./styles/ssh-machine-form.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "inactive() ? 'none' : 'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SshMachineForm {
  /** The machine to change. Without one the form adds a new one. */
  readonly machine = input<SshMachine | null>(null);
  readonly busy = input(false, { transform: flag });
  readonly error = input<string | null>(null);
  readonly canSave = input.required<boolean>();
  /** Out of sight, but with everything that was typed. */
  readonly inactive = input(false, { transform: flag });
  readonly dismissed = output();
  readonly save = output<SshMachine>();

  protected readonly id = `ssh-machine-form-${(instances += 1)}`;
  protected readonly helpUrl = SSH_HELP_URL;
  protected readonly keyIcon = password;
  protected readonly name = linkedSignal(() => this.machine()?.name ?? "");

  /** The browser has checked the fields before. */
  protected submit(event: Event, host: string, port: number, user: string): void {
    event.preventDefault();
    if (!this.busy() && this.canSave()) {
      this.save.emit({ name: this.name().trim(), host: host.trim(), port, user: user.trim() });
    }
  }
}
