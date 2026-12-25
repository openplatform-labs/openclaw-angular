import { ChangeDetectionStrategy, Component, computed, input, viewChild } from "@angular/core";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { resolveCloudProfileIconData } from "@ui/components/cloud-profile-icon-data.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionPlaceControlsOptions } from "@ui/pages/new-session/target-controls.ts";
import type { resolveWhereChip } from "@ui/pages/new-session/where-chip.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { CloudProfileIcon } from "../../../shared/session-actions/views/cloud-profile-icon";
import { iconFor } from "../../../shared/ui/icons";
import { devicePoolIcon, EnvironmentDeviceIcon } from "./picker-icons";
import { SessionPicker } from "./session-picker";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type WhereState = ReturnType<typeof resolveWhereChip>;

const content = lazyComponent(() =>
  retryControlUiImport(() => import("./where-picker-content")).then(
    (module) => module.WherePickerContent,
  ),
);

/** Where the session runs: the Gateway, another computer, or a cloud machine. */
@Component({
  selector: "app-where-chip",
  imports: [CloudProfileIcon, EnvironmentDeviceIcon, IconDirective, SessionPicker],
  template: `
    <app-session-picker
      kind="where"
      [label]="label()"
      [value]="pending() ? undefined : name()"
      [summary]="summary()"
      [triggerAttributes]="triggerAttributes()"
      [params]="params()"
      [content]="content"
      [contentInputs]="{ params: params(), state: state() }"
    >
      <ng-container ngProjectAs="[pickerIcon]">
        @switch (state().kind) {
          @case ("hosted") {
            <svg [appIcon]="icons.cloud"></svg>
          }
          @case ("cloud") {
            <app-cloud-profile-icon [profile]="profile()" />
          }
          @case ("local") {
            <svg [appIcon]="icons.home"></svg>
          }
          @case ("auto-device") {
            <svg [appIcon]="icons.pool"></svg>
          }
          @default {
            <app-environment-device-icon [device]="device()" />
          }
        }
      </ng-container>
    </app-session-picker>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhereChip {
  readonly params = input.required<NewSessionPlaceControlsOptions>();
  readonly state = input.required<WhereState>();

  private readonly picker = viewChild.required(SessionPicker);
  protected readonly content = content;
  protected readonly icons = {
    cloud: iconFor("cloud"),
    home: iconFor("home"),
    pool: devicePoolIcon,
  };
  protected readonly profile = computed(() => {
    const { cloudProfileId } = this.params().place;
    return this.state().cloudProfiles.find((profile) => profile.id === cloudProfileId);
  });
  protected readonly device = computed(() => {
    const { deviceId } = this.params().place;
    return this.state().devices.find((device) => device.deviceId === deviceId);
  });
  protected readonly name = computed(() => {
    const { kind, label } = this.state();
    return kind === "local"
      ? this.params().gateway.gatewayName.trim() || t("newSession.local")
      : label;
  });
  protected readonly pending = computed(
    () => this.state().kind === "local" && this.params().gateway.gatewayNamePending,
  );
  protected readonly label = computed(() =>
    this.pending() ? t("newSession.where") : `${t("newSession.where")}: ${this.name()}`,
  );
  protected readonly summary = computed(() => {
    const { cloudMachines, kind, operatingSystems, selectedMachineId, selectedOsId } = this.state();
    return kind === "cloud"
      ? [
          operatingSystems.find((os) => os.id === selectedOsId)?.label,
          cloudMachines.find((machine) => machine.id === selectedMachineId)?.label,
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  });
  protected readonly triggerAttributes = computed(() => {
    const { place } = this.params();
    const { hostedRuntimeId, kind } = this.state();
    const provider = resolveCloudProfileIconData(this.profile()).label;
    return {
      "aria-description":
        kind === "cloud" && provider
          ? t("newSession.cloudWorkerProvider", { provider })
          : undefined,
      "data-cloud-profile": place.cloudProfileId || undefined,
      "data-hosted-runtime": hostedRuntimeId || undefined,
      "data-machine-class": place.cloudSelection.machineClass || undefined,
      "data-os": place.cloudSelection.os || undefined,
      "data-device-id": place.deviceId || undefined,
      "data-auto-device": place.autoDevice ? "true" : undefined,
    };
  });

  elements(): readonly HTMLElement[] {
    return this.picker().elements();
  }
}
