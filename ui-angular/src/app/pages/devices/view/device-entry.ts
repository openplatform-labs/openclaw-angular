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
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { DevicesPageStore } from "../state/devices-page.store";
import type { DeviceRow, GatewayRow } from "../state/inventory-rows";
import { DeviceDesktopButton } from "./desktop-button";
import { DeviceAlerts } from "./device-alerts";
import { DeviceDisclosure } from "./device-disclosure";
import { DeviceFacts } from "./device-facts";
import { inventoryAccess } from "./inventory-access";

registerEnglishCatalog(registerDevicesEnglish);

/** A paired device, with its older pairings inside. */
@Component({
  selector: "app-device-entry",
  imports: [
    CdsButton,
    DeviceAlerts,
    DeviceDesktopButton,
    DeviceDisclosure,
    DeviceFacts,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    @let device = row();
    <details
      appDeviceDisclosure
      [setting]="setting()"
      [deviceId]="device.id"
      [name]="device.name"
      [meta]="device.meta"
    >
      <app-settings-status
        data-device-status
        [kind]="device.connected ? 'ok' : 'muted'"
        [label]="
          (device.connected ? 'devices.inventory.connected' : 'devices.inventory.offline') | t
        "
      />
      <app-device-alerts
        data-device-alerts
        [warnings]="device.warnings"
        [pressure]="device.pressure"
      />
      <ng-template #body>
        @if (device.desktopEnvironmentId || device.alias || device.removal) {
          <div class="device-entry__actions">
            @if (device.desktopEnvironmentId; as environmentId) {
              <app-device-desktop-button [environmentId]="environmentId" />
            }
            @if (device.alias; as alias) {
              <cds-button
                class="device-entry__alias"
                size="sm"
                kind="tertiary"
                data-device-action="editAlias"
                [attr.title]="access.deniedReason()"
                [disabled]="access.locked()"
                (click)="store.editAlias(alias)"
                >{{ "devices.inventory.editAlias" | t }}</cds-button
              >
            }
            @if (device.removal; as removal) {
              <cds-button
                class="device-entry__remove"
                size="sm"
                kind="danger-tertiary"
                data-device-action="remove"
                [attr.title]="access.deniedReason()"
                [disabled]="access.locked()"
                (click)="remove(removal)"
                >{{ "devices.inventory.removeAction" | t }}</cds-button
              >
            }
          </div>
        }
        <dl appDeviceFacts [facts]="device"></dl>
        @if (duplicates().length > 0) {
          <div class="device-group__dups">
            <p class="settings-row__desc">{{ duplicatesLabel() }}</p>
            @for (duplicate of duplicates(); track duplicate.id) {
              <app-device-entry [row]="duplicate" />
            }
          </div>
        }
      </ng-template>
    </details>
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceEntry {
  readonly row = input.required<DeviceRow>();
  readonly duplicates = input<readonly DeviceRow[]>([]);
  readonly duplicatesLabel = input<string | null>(null);

  protected readonly store = inject(DevicesPageStore);
  protected readonly access = inventoryAccess();
  protected readonly setting = computed(
    (): ControlUiSettingId => `devices.device.${this.row().id}`,
  );
  private readonly keepFocus = removedRowFocus(".device-entry__summary");

  protected remove(removal: NonNullable<DeviceRow["removal"]>): void {
    void this.keepFocus(() => this.store.removeEntry(removal));
  }
}

/** The computer that runs OpenClaw. */
@Component({
  selector: "app-gateway-entry",
  imports: [
    DeviceAlerts,
    DeviceDesktopButton,
    DeviceDisclosure,
    DeviceFacts,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    @let gateway = row();
    <details
      appDeviceDisclosure
      setting="devices.gateway"
      [name]="gateway.name"
      [meta]="gateway.meta"
    >
      <app-settings-status
        data-device-status
        kind="ok"
        [label]="'devices.inventory.connected' | t"
      />
      <app-device-alerts data-device-alerts [pressure]="gateway.pressure" />
      <ng-template #body>
        @if (gateway.desktopEnvironmentId; as environmentId) {
          <div class="device-entry__actions">
            <app-device-desktop-button [environmentId]="environmentId" />
          </div>
        }
        <dl appDeviceFacts [facts]="facts()"></dl>
      </ng-template>
    </details>
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayEntry {
  readonly row = input.required<GatewayRow>();
  protected readonly facts = computed(() => ({ ...this.row(), id: this.row().deviceId }));
}
