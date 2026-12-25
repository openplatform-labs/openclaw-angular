import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import type { NativeDeviceSettingsSnapshot } from "@ui/app/native-device-settings.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSegmented,
  type SettingsSegmentedOption,
} from "../../../shared/settings-kit/settings-segmented";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { NativeSettings } from "../state/native-settings";
import { listPermissions } from "../state/visible-permissions";
import { NativeToggleRow } from "./native-rows";

registerEnglishCatalog(registerSettingsEnglish);

const MODES = ["off", "whileUsing", "always"] as const;

/** What the system allows the app to do. */
@Component({
  selector: "app-device-permissions",
  imports: [
    CdsButton,
    IconDirective,
    NativeToggleRow,
    SettingsRow,
    SettingsSection,
    SettingsSegmented,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    @let device = snapshot();
    @if (device.permissions.entries.length > 0) {
      <app-settings-section [heading]="'configPage.deviceSettings.systemAccess' | t">
        @for (permission of permissions(); track permission.id) {
          @let title = permission.title | t;
          <app-settings-row
            stacked="narrow"
            [setting]="\`device.permissions.\${permission.id}\`"
            [label]="title"
            [description]="permission.hint | t"
          >
            <div class="settings-permission-control">
              <app-settings-status kind="muted" [dot]="false">
                @if (permission.granted) {
                  <svg class="settings-permission-check" [appIcon]="checkIcon"></svg>
                }
                {{ permission.status | t }}
              </app-settings-status>
              @if (permission.canRequest) {
                <cds-button
                  size="sm"
                  kind="tertiary"
                  data-permission-action="request"
                  (click)="native.capability?.requestPermission(permission.id)"
                  >{{ "configPage.deviceSettings.grant" | t
                  }}<span class="sr-only">: {{ title }}</span></cds-button
                >
              }
              @if (permission.canOpenSettings) {
                <cds-button
                  size="sm"
                  data-permission-action="settings"
                  [class.settings-permission-recovery]="permission.canRequest"
                  [kind]="permission.canRequest ? 'ghost' : 'tertiary'"
                  (click)="native.capability?.openSystemSettings(permission.id)"
                  >{{ "configPage.deviceSettings.openSystemSettings" | t
                  }}<span class="sr-only">: {{ title }}</span></cds-button
                >
              }
            </div>
          </app-settings-row>
        }
      </app-settings-section>
    }
    @if (device.permissions.location; as location) {
      <app-settings-section [heading]="'configPage.deviceSettings.location' | t">
        <app-settings-row
          setting="device.permissions.location.mode"
          stacked="narrow"
          [label]="'configPage.deviceSettings.locationAccess' | t"
          [description]="locationHint()"
        >
          <app-settings-segmented
            [options]="modes()"
            [value]="mode()"
            (valueChange)="changeMode($event)"
          />
        </app-settings-row>
        @if (location.preciseEditable ?? device.device.platform === "macos") {
          <app-native-toggle-row
            key="permissions.location.precise"
            name="preciseLocation"
            hint="preciseLocationHint"
            [checked]="location.precise"
            [disabled]="location.mode === 'off'"
          />
        } @else {
          <app-settings-row
            info
            stacked="narrow"
            [label]="'configPage.deviceSettings.preciseLocation' | t"
            [description]="'configPage.deviceSettings.preciseLocationReadOnlyHint' | t"
          >
            <div class="settings-permission-control">
              <app-settings-status
                kind="muted"
                [dot]="false"
                [label]="
                  'configPage.deviceSettings.preciseLocationStatuses.' +
                    (location.precise ? 'enabled' : 'disabled') | t
                "
              />
              <cds-button
                size="sm"
                kind="tertiary"
                data-permission-action="settings"
                (click)="native.capability?.openSystemSettings('location')"
                >{{ "configPage.deviceSettings.openSettings" | t
                }}<span class="sr-only"
                  >: {{ "configPage.deviceSettings.preciseLocation" | t }}</span
                ></cds-button
              >
            </div>
          </app-settings-row>
        }
      </app-settings-section>
    }
    @if (device.capabilities?.activeComputerPresenceEnabled !== undefined) {
      <app-settings-section [heading]="'configPage.deviceSettings.privacy' | t">
        <app-native-toggle-row
          key="capabilities.activeComputerPresenceEnabled"
          name="activePresence"
          hint="activePresenceHint"
          [checked]="device.capabilities?.activeComputerPresenceEnabled"
        />
      </app-settings-section>
    }
  `,
  styleUrl: "./device-permissions.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicePermissions {
  protected readonly native = inject(NativeSettings);
  readonly snapshot = input.required<NativeDeviceSettingsSnapshot>();

  protected readonly checkIcon = checkmark;
  protected readonly permissions = computed(() => listPermissions(this.snapshot()));
  protected readonly modes = computed<SettingsSegmentedOption<(typeof MODES)[number]>[]>(() =>
    MODES.map((value) => ({
      value,
      label: t(`configPage.deviceSettings.locationModes.${value}`),
    })),
  );
  protected readonly mode = this.native.choice(
    computed(() => this.snapshot().permissions.location?.mode ?? "off"),
  );
  protected readonly locationHint = computed(() => {
    const hint = t("configPage.deviceSettings.locationHint");
    return this.snapshot().device.platform === "macos"
      ? `${hint} ${t("configPage.deviceSettings.locationAlwaysHint")}`
      : hint;
  });

  protected changeMode(mode: (typeof MODES)[number]): void {
    this.mode.choose(mode);
    this.native.set("permissions.location.mode", mode);
  }
}
