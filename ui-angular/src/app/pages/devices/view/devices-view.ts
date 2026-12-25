import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { DevicesPageStore } from "../state/devices-page.store";
import { NodeBindings } from "./bindings-section";
import { ExecApprovals } from "./exec-approvals-section";
import { DeviceInventory } from "./inventory-section";
import { PendingDevices } from "./pending-section";

/** Everything below the title of the page. */
@Component({
  selector: "app-devices-view",
  imports: [
    DeviceInventory,
    ExecApprovals,
    InlineAlert,
    NodeBindings,
    PendingDevices,
    SettingsPage,
    SettingsSkeleton,
  ],
  template: `
    <app-settings-page wide>
      @if (store.inventoryReady()) {
        @if (store.readOnlyNotice(); as notice) {
          <app-inline-alert tone="info" role="note">{{ notice }}</app-inline-alert>
        }
        @for (error of errors(); track error) {
          <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
        }
        <app-pending-devices />
        <app-device-inventory />
        @if (store.canAdmin()) {
          <app-exec-approvals />
        }
        <app-node-bindings />
      } @else {
        <app-settings-skeleton />
      }
    </app-settings-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicesView {
  protected readonly store = inject(DevicesPageStore);
  protected readonly errors = computed(() => {
    const { store } = this;
    const errors = [
      store.devicesError(),
      store.devicesLoadError(),
      store.lastError(),
      store.nodesLoadError(),
    ];
    return [...new Set(errors.filter((error) => typeof error === "string" && error !== ""))];
  });
}
