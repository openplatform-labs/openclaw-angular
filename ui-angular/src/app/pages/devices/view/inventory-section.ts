import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { CopyButton } from "../../../shared/ui/copy-button";
import { DevicesPageStore } from "../state/devices-page.store";
import { DeviceMeta } from "./device-disclosure";
import { DeviceEntry, GatewayEntry } from "./device-entry";
import { inventoryAccess } from "./inventory-access";
import { SshEntry } from "./ssh-entry";

registerEnglishCatalog(registerDevicesEnglish);

/** The Gateway, the paired devices, the SSH machines, and who is connected without being paired. */
@Component({
  selector: "app-device-inventory",
  imports: [
    CdsButton,
    CopyButton,
    DeviceEntry,
    DeviceMeta,
    GatewayEntry,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSkeleton,
    SshEntry,
    TranslatePipe,
  ],
  template: `
    @let inventory = store.inventory();
    <app-settings-section [heading]="inventory.title">
      @if (inventory.stale.length > 0) {
        <cds-button
          data-section-action
          size="sm"
          kind="tertiary"
          data-device-action="cleanup"
          [attr.title]="access.deniedReason()"
          [disabled]="access.locked()"
          (click)="store.removeStaleEntries(inventory.stale)"
          >{{
            "devices.inventory.cleanupStale" | t: { count: "" + inventory.stale.length }
          }}</cds-button
        >
      }
      @if (inventory.gateway; as gateway) {
        <app-gateway-entry [row]="gateway" />
      }
      @for (row of inventory.rows; track row.id) {
        @if (row.kind === "ssh") {
          <app-ssh-entry [row]="row" />
        } @else {
          <app-device-entry
            [row]="row"
            [duplicates]="row.duplicates"
            [duplicatesLabel]="row.duplicatesLabel"
          />
        }
      } @empty {
        @if (loading()) {
          <app-settings-skeleton />
        } @else if (store.connected() || store.devicesList()) {
          <app-settings-empty [message]="'devices.inventory.empty' | t" />
        }
      }
    </app-settings-section>
    @if (inventory.unpaired.length > 0) {
      <app-settings-section [heading]="'devices.inventory.connectedWithoutPairing' | t">
        @for (client of inventory.unpaired; track client.key) {
          <app-settings-row class="device-entry" info [label]="client.name">
            <app-device-meta data-row-description [parts]="client.meta" />
            @if (client.deviceId; as deviceId) {
              <app-copy-button
                bare
                [text]="deviceId"
                [label]="'devices.inventory.copyDeviceId' | t"
              />
            }
          </app-settings-row>
        }
      </app-settings-section>
    }
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceInventory {
  protected readonly store = inject(DevicesPageStore);
  protected readonly access = inventoryAccess();
  protected readonly loading = computed(
    () =>
      this.store.nodesLoading() ||
      (!this.store.devicesList() && (this.store.inventoryPending() || this.store.devicesLoading())),
  );
}
