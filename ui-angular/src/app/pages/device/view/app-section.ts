import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { SettingsSelectOption } from "../../../shared/settings-kit/settings-select";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { NativeAttempt } from "../state/native-attempt";
import { NativeSettings } from "../state/native-settings";
import { NativeSelectRow, NativeToggleRow } from "./native-rows";

registerEnglishCatalog(registerSettingsEnglish);

type AppSettings = NonNullable<NativeDeviceSettingsSnapshot["app"]>;

/** How the app itself looks and starts. */
@Component({
  selector: "app-native-app-section",
  imports: [
    CdsButton,
    NativeSelectRow,
    NativeToggleRow,
    SettingsRow,
    SettingsSection,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    @let app = settings();
    <app-settings-section [heading]="'configPage.deviceSettings.app' | t">
      <app-native-toggle-row
        key="app.nativeExperienceEnabled"
        name="nativeExperience"
        hint="nativeExperienceHint"
        [checked]="app.nativeExperienceEnabled"
      />
      @if (app.appearance; as appearance) {
        <app-native-select-row
          key="app.appearance"
          name="appearance"
          [value]="appearance"
          [options]="appearances()"
        />
      }
      <app-native-toggle-row
        key="app.notificationsEnabled"
        name="notificationsEnabled"
        hint="notificationsEnabledHint"
        [checked]="app.notificationsEnabled"
      />
      <app-native-toggle-row
        key="app.showDockIcon"
        name="showDockIcon"
        hint="showDockIconHint"
        [checked]="app.showDockIcon"
      />
      @if (app.iconStyle; as iconStyle) {
        <app-native-select-row
          key="app.iconStyle"
          name="iconStyle"
          hint="iconStyleHint"
          [value]="iconStyle.selectedId"
          [options]="iconStyles()"
          [disabled]="iconStyle.available.length === 0"
        />
      }
      <app-native-toggle-row
        key="app.iconAnimationsEnabled"
        name="iconAnimations"
        hint="iconAnimationsHint"
        [checked]="app.iconAnimationsEnabled"
      />
      @if (app.launchAtLogin !== undefined) {
        <app-settings-toggle-row
          setting="device.app.launchAtLogin"
          [label]="'configPage.deviceSettings.launchAtLogin' | t"
          [description]="
            app.launchAtLoginAvailable === false
              ? ('configPage.deviceSettings.launchAtLoginUnavailable' | t)
              : null
          "
          [error]="launch.error()"
          [checked]="launchAtLogin()"
          [disabled]="app.launchAtLoginAvailable === false"
          (checkedChange)="launchAtLogin.choose($event); launch.set($event)"
        />
      }
      @if (app.keepGatewayRunning !== undefined) {
        <app-settings-toggle-row
          setting="device.app.keepGatewayRunning"
          [label]="'configPage.deviceSettings.keepGatewayRunning' | t"
          [description]="'configPage.deviceSettings.keepGatewayRunningHint' | t"
          [error]="hosting.error()"
          [status]="hosting.saving() ? 'saving' : null"
          [checked]="keepGatewayRunning()"
          [disabled]="app.keepGatewayRunningAvailable !== true"
          (checkedChange)="keepGatewayRunning.choose($event); hosting.set($event)"
        />
      }
      <app-native-toggle-row
        key="app.quickChatEnabled"
        name="quickChat"
        hint="quickChatHint"
        [checked]="app.quickChatEnabled"
      />
      @if (app.quickChatShortcut !== undefined) {
        <app-settings-row
          setting="device.app.quickChatShortcut"
          [label]="'configPage.deviceSettings.quickChatShortcut' | t"
        >
          <app-settings-value
            [value]="app.quickChatShortcut ?? ('configPage.deviceSettings.notSet' | t)"
          />
          <cds-button
            size="sm"
            kind="tertiary"
            (click)="native.capability?.openPanel('quick-chat-shortcut')"
            >{{ "configPage.deviceSettings.changeShortcut" | t }}</cds-button
          >
        </app-settings-row>
      }
    </app-settings-section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppSection {
  protected readonly native = inject(NativeSettings);
  readonly settings = input.required<AppSettings>();

  protected readonly appearances = computed<SettingsSelectOption[]>(() =>
    ["system", "light", "dark"].map((value) => ({
      value,
      label: t(`configPage.deviceSettings.appearanceModes.${value}`),
    })),
  );
  protected readonly iconStyles = computed<SettingsSelectOption[]>(
    () =>
      this.settings().iconStyle?.available.map(({ id, name }) => ({ value: id, label: name })) ??
      [],
  );
  protected readonly launch = new NativeAttempt("app.launchAtLogin");
  protected readonly launchAtLogin = this.native.choice(
    computed(() => this.settings().launchAtLogin ?? false),
  );
  /** Takes a while, because the gateway has to start or stop. */
  protected readonly hosting = new NativeAttempt("app.keepGatewayRunning");
  protected readonly keepGatewayRunning = this.native.choice(
    computed(() => this.settings().keepGatewayRunning ?? false),
  );
}
