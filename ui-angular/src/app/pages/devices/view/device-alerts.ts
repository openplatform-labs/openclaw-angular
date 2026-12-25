import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import type { DeviceRow, EntryWarning } from "../state/inventory-rows";
import { DeviceMeta } from "./device-disclosure";

/** What needs attention, beside the short facts of a device: warnings, then scarce resources. */
@Component({
  selector: "app-device-alerts",
  imports: [DeviceMeta, SettingsStatus],
  template: `
    @for (warning of warnings(); track warning.kind) {
      <span [attr.title]="warning.detail">
        <app-settings-status kind="warn" [label]="warning.label" />
      </span>
    }
    @if (pressure(); as pressure) {
      <app-settings-status [kind]="pressure.kind">
        <app-device-meta [parts]="pressure.parts" />
      </app-settings-status>
    }
  `,
  styleUrl: "./styles/entries.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "device-entry__alerts" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceAlerts {
  readonly warnings = input<readonly EntryWarning[]>([]);
  readonly pressure = input.required<DeviceRow["pressure"]>();
}
