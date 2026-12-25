import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ControlUiSettingId } from "@openclaw-src/shared/control-ui-settings/index.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { removedRowFocus } from "../../../shared/settings-kit/removed-row-focus";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { DevicesPageStore } from "../state/devices-page.store";
import type { SshRow } from "../state/inventory-rows";
import { DeviceDisclosure } from "./device-disclosure";

registerEnglishCatalog(registerDevicesEnglish);

/** A machine that agents reach over SSH. */
@Component({
  selector: "app-ssh-entry",
  imports: [CdsButton, DeviceDisclosure, InlineAlert, TranslatePipe],
  template: `
    @let entry = row();
    <details appDeviceDisclosure [setting]="setting()" [name]="entry.name" [meta]="meta()">
      <ng-template #body>
        @if (entry.machine; as machine) {
          <span class="settings-row__desc">{{
            "devices.ssh.example" | t: { name: machine.name }
          }}</span>
          <div class="device-entry__actions">
            <cds-button
              size="sm"
              kind="tertiary"
              data-device-action="editSsh"
              [disabled]="!store.canEditSsh()"
              (click)="store.editSsh(machine)"
              >{{ "devices.ssh.editAction" | t }}</cds-button
            >
            <cds-button
              size="sm"
              kind="danger-tertiary"
              data-device-action="removeSsh"
              [disabled]="!store.canEditSsh()"
              (click)="remove(machine)"
              >{{ "devices.inventory.removeAction" | t }}</cds-button
            >
          </div>
          @if (store.sshRemoveErrors().get(machine.name); as error) {
            <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
          }
        }
      </ng-template>
    </details>
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SshEntry {
  readonly row = input.required<SshRow>();

  protected readonly store = inject(DevicesPageStore);
  protected readonly setting = computed(
    (): ControlUiSettingId => `gateway.nodes.ssh.${this.row().name}`,
  );
  protected readonly meta = computed(() => {
    const { address } = this.row();
    return [address ? `SSH · ${address}` : "SSH"];
  });
  private readonly keepFocus = removedRowFocus(".device-entry__summary");

  protected remove(machine: NonNullable<SshRow["machine"]>): void {
    void this.keepFocus(() => this.store.removeSsh(machine));
  }
}
