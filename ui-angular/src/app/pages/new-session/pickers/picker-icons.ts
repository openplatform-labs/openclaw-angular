import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { strokeIconData, type IconData } from "@ui/components/icon-data-types.ts";
import { resolveMacFormFactorFromName } from "@ui/lib/mac-form-factor.ts";
import type { DevicePlacementOption } from "@ui/pages/new-session/device-placement.ts";
import type { NewSessionTerminalHost } from "@ui/pages/new-session/terminal-start.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** Any of the user's computers. */
export const devicePoolIcon = strokeIconData([
  ["rect", { x: "2", y: "7", width: "14", height: "11" }],
  ["path", { d: "M6 7V3h16v12h-6M6 22h6M9 18v4" }],
]);

export const connectDeviceIcon = strokeIconData([
  ["circle", { cx: "12", cy: "12", r: "9" }],
  ["path", { d: "M12 8v8M8 12h8" }],
]);

export const projectFolderIcon = strokeIconData([
  [
    "path",
    {
      d: "M18 19a5 5 0 0 1-5-5v8M9 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v5",
    },
  ],
  ["circle", { cx: "13", cy: "12", r: "2" }],
  ["circle", { cx: "20", cy: "19", r: "2" }],
]);

type MacForm = "laptop" | "mini" | "studio";

const macIcons: Readonly<Record<MacForm, IconData>> = {
  laptop: strokeIconData([
    [
      "path",
      {
        d: "M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z",
      },
    ],
    ["path", { d: "M20.054 15.987H3.946" }],
  ]),
  mini: strokeIconData([
    [
      "path",
      {
        d: "M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z",
      },
    ],
    ["path", { d: "M21.946 12.013H2.054M6 16h.01M10 16h.01" }],
  ]),
  studio: strokeIconData([
    ["path", { d: "m3 8 3-4h12l3 4v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" }],
    ["path", { d: "M3 8h18M6 15h2M11 15h2M17 15h.01" }],
  ]),
};

const isMacForm = (form: string | undefined): form is MacForm =>
  form !== undefined && Object.hasOwn(macIcons, form);

/** A drawing of the Mac that the name of a device describes, or a screen. */
@Component({
  selector: "app-environment-device-icon",
  imports: [IconDirective],
  template: `
    @if (form(); as form) {
      <span class="new-session-page__device-icon" [attr.data-form]="form">
        <svg [appIcon]="macIcons[form]"></svg>
      </span>
    } @else {
      <svg [appIcon]="monitor"></svg>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentDeviceIcon {
  readonly device = input<Pick<DevicePlacementOption, "label" | "platform">>();
  protected readonly macIcons = macIcons;
  protected readonly monitor = iconFor("monitor");
  protected readonly form = computed(() => {
    const platform = this.device()?.platform?.trim();
    if (platform && !/^(?:darwin|macos|mac os(?: x)?)\b/iu.test(platform)) {
      return undefined;
    }
    const form = resolveMacFormFactorFromName(this.device()?.label);
    return isMacForm(form) ? form : undefined;
  });
}

@Component({
  selector: "app-terminal-host-icon",
  imports: [EnvironmentDeviceIcon, IconDirective],
  template: `
    @if (host()?.hostId === "gateway:local") {
      <svg [appIcon]="home"></svg>
    } @else {
      <app-environment-device-icon [device]="host()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalHostIcon {
  readonly host = input<NewSessionTerminalHost>();
  protected readonly home = iconFor("home");
}
