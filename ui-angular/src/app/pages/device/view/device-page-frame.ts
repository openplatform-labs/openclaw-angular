import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { LearnMoreLink } from "../../../shared/settings-kit/links";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { NativeSettings } from "../state/native-settings";

registerEnglishCatalog(registerSettingsEnglish);

/** Title of a page about this device, and what it says while the app has not answered. */
@Component({
  selector: "app-device-page-frame",
  imports: [
    LearnMoreLink,
    SettingsEmpty,
    SettingsPage,
    SettingsPageHeader,
    SettingsSection,
    SettingsWorkspace,
    TranslatePipe,
  ],
  template: `
    <app-settings-page-header [heading]="heading()" [subtitle]="subtitle()">
      <ng-container ngProjectAs="[data-page-subtitle]">
        {{ " " }}<app-learn-more-link [url]="native.docsUrl()" />
      </ng-container>
    </app-settings-page-header>
    <app-settings-workspace>
      <app-settings-page>
        @if (!native.capability) {
          <app-settings-section>
            <app-settings-empty live [message]="'configPage.deviceSettings.appOnly' | t" />
          </app-settings-section>
        } @else if (!native.snapshot()) {
          <app-settings-empty [message]="'configPage.deviceSettings.loading' | t" />
        }
        <ng-content />
      </app-settings-page>
    </app-settings-workspace>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicePageFrame {
  protected readonly native = inject(NativeSettings);
  readonly heading = input.required<string>();
  readonly subtitle = input.required<string>();
}
