import { ChangeDetectionStrategy, Component } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { MediaDeviceRow } from "./media-device-row";

registerEnglishCatalog(registerSettingsEnglish);

/** The devices for calls. */
@Component({
  selector: "app-media-devices",
  imports: [MediaDeviceRow, SettingsSection, TranslatePipe],
  template: `
    <app-settings-section [id]="id" [heading]="'configView.chatPrefs.devices' | t">
      <app-media-device-row kind="microphone" />
      <app-media-device-row kind="camera" />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MediaDevices {
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.devices;
}
