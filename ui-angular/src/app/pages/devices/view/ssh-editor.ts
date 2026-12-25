import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DialogHeader } from "../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../shared/dialogs/modal-dialog";
import { DevicesPageStore } from "../state/devices-page.store";
import type { SshMachine } from "../state/ssh-machines";
import { SshMachineForm } from "./ssh-machine-form";

registerEnglishCatalog(registerDevicesEnglish);

/** Changes an SSH machine. The dialog stays open until the change is saved. */
@Component({
  selector: "app-ssh-editor",
  imports: [DialogHeader, ModalDialog, SshMachineForm, TranslatePipe],
  template: `
    @let title = "devices.ssh.edit" | t;
    <openclaw-modal-dialog [label]="title" (modalCancel)="store.closeSshEditor()">
      <section class="oc-dialog">
        <openclaw-dialog-header [title]="title" (closeRequest)="store.closeSshEditor()" />
        <app-ssh-machine-form
          [machine]="machine()"
          [busy]="store.sshSaving()"
          [error]="store.sshError()"
          [canSave]="store.canSaveSsh()"
          (dismissed)="store.closeSshEditor()"
          (save)="store.saveSsh($event)"
        />
      </section>
    </openclaw-modal-dialog>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SshEditor {
  readonly machine = input.required<SshMachine>();
  protected readonly store = inject(DevicesPageStore);
}
