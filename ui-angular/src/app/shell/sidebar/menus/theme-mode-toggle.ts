import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { ThemeMode } from "@ui/app/theme.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuRow } from "../../../shared/floating/menu-row.directive";
import type { MenuItem } from "../../../shared/floating/menu";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";

const NEXT: Readonly<Record<ThemeMode, ThemeMode>> = {
  system: "light",
  light: "dark",
  dark: "system",
};
const ICONS = { system: iconFor("monitor"), light: iconFor("sun"), dark: iconFor("moon") };

export const THEME_MODE_ITEM = "command:theme";

/** A row of a menu that goes from the system's colour mode to light, to dark, and back. */
@Component({
  selector: "openclaw-theme-mode-toggle",
  imports: [IconDirective, MenuRow, Tooltip],
  template: `
    <button
      type="button"
      class="theme-mode-toggle"
      [appMenuRow]="item()"
      [appTooltip]="item().label"
      [appTooltipOptions]="{ describe: false }"
      (click)="modeChange.emit({ mode: next(), element: button })"
      #button
    >
      <svg [appIcon]="icon()"></svg>
    </button>
  `,
  styleUrl: "./styles/theme-mode-toggle.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeModeToggle {
  readonly mode = input.required<ThemeMode>();
  /** `element` is where the change of colours starts from. */
  readonly modeChange = output<{ mode: ThemeMode; element: HTMLElement }>();

  protected readonly next = computed(() => NEXT[this.mode()]);
  protected readonly icon = computed(() => ICONS[this.mode()]);
  protected readonly item = computed((): MenuItem => ({
    id: THEME_MODE_ITEM,
    label: t("common.colorModeOption", { mode: t(`common.${this.mode()}`) }),
    closeOnSelect: false,
  }));
}
