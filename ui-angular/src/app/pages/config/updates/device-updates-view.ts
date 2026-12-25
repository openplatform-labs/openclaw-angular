import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import type { DeviceUpdates } from "./device-updates";

/** Updates of the app around this page. */
@Component({
  selector: "app-device-updates",
  imports: [
    CdsButton,
    RetryAction,
    SettingsRow,
    SettingsSection,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    @if (device().view(); as view) {
      <app-settings-section [heading]="view.title">
        <app-settings-row info [label]="'updates.device.version' | t">
          <app-settings-value [value]="view.version" />
        </app-settings-row>
        @if (view.unavailable; as unavailable) {
          <app-settings-row
            info
            [label]="'updates.device.unavailable' | t"
            [description]="unavailable.reason"
          />
        } @else {
          <app-settings-toggle-row
            setting="device.updates.automatic"
            [label]="'updates.device.automatic' | t"
            [checked]="view.automatic.checked"
            [status]="view.automatic.saving ? 'saving' : null"
            [error]="view.automatic.error"
            [accept]="change"
          >
            @if (view.automatic.error) {
              <app-retry-action (retry)="device().retry()" />
            }
          </app-settings-toggle-row>
          <app-settings-row setting="updates.deviceCheck" [label]="'updates.device.check' | t">
            <cds-button size="sm" (click)="device().check()">{{
              "updates.device.check" | t
            }}</cds-button>
          </app-settings-row>
        }
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceUpdatesView {
  readonly device = input.required<DeviceUpdates>();

  /** The state shows the change, and takes it back when the app refuses it. */
  protected readonly change = (checked: boolean): boolean => {
    void this.device().setAutomatic(checked);
    return false;
  };
}
