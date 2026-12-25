import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { NativeSettings } from "../state/native-settings";
import { AppSection } from "./app-section";
import { BrowserSections } from "./browser-sections";
import { CapabilitiesSection } from "./capabilities-section";
import { NativeToggleRow } from "./native-rows";

registerEnglishCatalog(registerSettingsEnglish);

/** Every setting that the app on this device has told about. */
@Component({
  selector: "app-device-settings",
  imports: [
    AppSection,
    BrowserSections,
    CapabilitiesSection,
    CdsButton,
    NativeToggleRow,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
  ],
  template: `
    @let device = snapshot();
    @if (device.app; as app) {
      <app-native-app-section [settings]="app" />
    }
    <app-native-capabilities-section [snapshot]="device" />
    @if (device.browser; as browser) {
      <app-native-browser-sections [browser]="browser" />
    }
    @if (device.app?.debugPaneEnabled !== undefined) {
      <app-settings-section [heading]="'configPage.deviceSettings.developer' | t">
        <app-native-toggle-row
          key="app.debugPaneEnabled"
          name="debugTools"
          [checked]="device.app?.debugPaneEnabled"
        />
        @if (device.app?.debugPaneEnabled) {
          <app-settings-row
            setting="device.debugWindow"
            [label]="'configPage.deviceSettings.debugWindow' | t"
          >
            <cds-button size="sm" kind="tertiary" (click)="native.capability?.openPanel('debug')">{{
              "configPage.deviceSettings.openDebug" | t
            }}</cds-button>
          </app-settings-row>
        }
      </app-settings-section>
    }
    @if (device.device.platform === "ios") {
      <app-settings-section [heading]="'configPage.deviceSettings.device' | t">
        @for (panel of panels; track panel) {
          @let title = "configPage.deviceSettings.panels." + panel | t;
          <app-settings-row [setting]="\`device.panels.\${panel}\`" [label]="title">
            <cds-button size="sm" kind="tertiary" (click)="native.capability?.openPanel(panel)"
              >{{ "configPage.deviceSettings.openPanel" | t
              }}<span class="sr-only"> {{ title }}</span></cds-button
            >
          </app-settings-row>
        }
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceSettings {
  protected readonly native = inject(NativeSettings);
  readonly snapshot = input.required<NativeDeviceSettingsSnapshot>();
  protected readonly panels = ["diagnostics", "licenses", "about", "watch"] as const;
}
