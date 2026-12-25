import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import { deviceSettingsGroupLabelKey, titleForRoute } from "@ui/app-navigation.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { NativeSettings } from "./state/native-settings";
import { DevicePageFrame } from "./view/device-page-frame";
import { DevicePermissions } from "./view/device-permissions";
import { DeviceSettings } from "./view/device-settings";

registerEnglishCatalog(registerSettingsEnglish);

/** Settings and system permissions of the OpenClaw app that shows this page. */
@Component({
  selector: "app-device-page",
  imports: [DevicePageFrame, DevicePermissions, DeviceSettings],
  providers: [NativeSettings],
  template: `
    <app-device-page-frame [heading]="heading()" [subtitle]="subtitle()">
      @if (native.snapshot(); as snapshot) {
        @if (permissions()) {
          <app-device-permissions [snapshot]="snapshot" />
        } @else {
          <app-device-settings [snapshot]="snapshot" />
        }
      }
    </app-device-page-frame>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevicePage {
  protected readonly native = inject(NativeSettings);
  readonly routeId = input.required<string>();

  protected readonly permissions = computed(() => this.routeId() === "device-permissions");
  protected readonly heading = computed(() =>
    this.permissions()
      ? titleForRoute("device-permissions", t)
      : t(deviceSettingsGroupLabelKey(this.native.snapshot())),
  );
  protected readonly subtitle = computed(() => {
    const key = this.permissions() ? "permissionsIntro" : "intro";
    const mac = this.native.platform() === "macos";
    return t(`configPage.deviceSettings.${key}${mac ? "" : "Ios"}`);
  });

  constructor() {
    inject(ROUTE_PAGE, { optional: true })?.connect({
      status: signal({ kind: "ready" }),
      reload: () => this.native.capability?.refresh(),
    });
  }
}
