import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { SettingsSelectOption } from "../../../shared/settings-kit/settings-select";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { NativeSelectRow, NativeToggleRow } from "./native-rows";

registerEnglishCatalog(registerSettingsEnglish);

const SHARING_KINDS = { error: "danger", running: "ok", starting: "muted", off: "muted" } as const;

/** What agents may do on this device. */
@Component({
  selector: "app-native-capabilities-section",
  imports: [
    NativeSelectRow,
    NativeToggleRow,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    @let device = snapshot();
    @if (device.capabilities; as capabilities) {
      <app-settings-section [heading]="'configPage.deviceSettings.capabilities' | t">
        <app-native-toggle-row
          key="capabilities.canvasEnabled"
          name="canvas"
          hint="canvasHint"
          [checked]="capabilities.canvasEnabled"
        />
        <app-native-toggle-row
          key="capabilities.cameraEnabled"
          name="camera"
          hint="cameraHint"
          [checked]="capabilities.cameraEnabled"
        />
        <app-native-toggle-row
          key="capabilities.keepAwakeEnabled"
          name="keepAwake"
          [hint]="device.device.platform === 'ios' ? 'keepAwakeHint' : 'keepAwakeComputerHint'"
          [checked]="capabilities.keepAwakeEnabled"
        />
        @if (capabilities.healthSummaryAvailable) {
          <app-native-toggle-row
            key="capabilities.healthSummaryEnabled"
            name="healthSummary"
            hint="healthSummaryHint"
            [checked]="capabilities.healthSummaryEnabled"
          />
        }
        <app-native-toggle-row
          key="capabilities.computerControlEnabled"
          name="computerControl"
          hint="computerControlHint"
          [checked]="capabilities.computerControlEnabled"
        />
        <app-native-toggle-row
          key="capabilities.desktopSharingEnabled"
          name="desktopSharing"
          [hint]="
            device.device.platform === 'macos' ? 'desktopSharingHint' : 'desktopSharingComputerHint'
          "
          [checked]="capabilities.desktopSharingEnabled"
        />
        @if (device.desktopSharing; as sharing) {
          <app-settings-row
            info
            [label]="'configPage.deviceSettings.desktopSharingStatus' | t"
            [description]="sharing.detail"
          >
            <app-settings-status
              [kind]="sharingKinds[sharing.state]"
              [label]="'configPage.deviceSettings.desktopSharingStates.' + sharing.state | t"
            />
          </app-settings-row>
        }
        <app-native-toggle-row
          key="capabilities.unattendedDesktopEnabled"
          name="unattendedDesktop"
          hint="unattendedDesktopHint"
          [checked]="capabilities.unattendedDesktopEnabled"
        />
        @if (device.desktopAvailability; as desktop) {
          <app-settings-row info [label]="'configPage.deviceSettings.desktopAvailability' | t">
            <app-settings-status
              [kind]="desktop.state === 'unlocked' ? 'ok' : 'warn'"
              [label]="'configPage.deviceSettings.desktopStates.' + desktop.state | t"
            />
          </app-settings-row>
        }
        @if (capabilities.computerControlEnabled && capabilities.computerControlProvider) {
          <app-native-select-row
            key="capabilities.computerControlProvider"
            name="computerControlProvider"
            [value]="capabilities.computerControlProvider"
            [options]="providers()"
          />
        }
        <app-native-toggle-row
          key="capabilities.peekabooBridgeEnabled"
          name="peekabooBridge"
          hint="peekabooBridgeHint"
          [checked]="capabilities.peekabooBridgeEnabled"
          [disabled]="!capabilities.computerControlEnabled"
        />
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CapabilitiesSection {
  readonly snapshot = input.required<NativeDeviceSettingsSnapshot>();

  protected readonly sharingKinds = SHARING_KINDS;
  protected readonly providers = computed<SettingsSelectOption[]>(() => {
    const bundled = this.snapshot().capabilities?.cuaDriverBundled === true;
    return [
      { value: "peekaboo", label: t("configPage.deviceSettings.peekaboo") },
      {
        value: "cua",
        label: t(`configPage.deviceSettings.${bundled ? "cua" : "cuaUnavailable"}`),
        disabled: !bundled,
      },
    ];
  });
}
