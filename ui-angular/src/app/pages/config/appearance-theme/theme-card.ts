import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import download from "@carbon/icons/es/download/16.js";
import type { CatalogTheme } from "@ui/app/theme-catalog.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { themeChipStyle } from "./theme-chips";
import type { ThemeOption } from "./theme-selection";

/** One theme, as a small picture of the interface in its colours. */
@Component({
  selector: "button[appThemeCard]",
  imports: [IconDirective],
  template: `
    <span class="settings-theme-card__swatch" aria-hidden="true" [style]="chips()">
      @if (option().id !== "custom" || active()) {
        <span class="settings-theme-card__palette">
          <span class="settings-theme-card__line"></span>
          <span class="settings-theme-card__line settings-theme-card__line--short"></span>
          <span class="settings-theme-card__chips">
            <span class="settings-theme-card__chip settings-theme-card__chip--accent"></span>
            <span class="settings-theme-card__chip settings-theme-card__chip--accent-2"></span>
          </span>
        </span>
      } @else {
        <svg class="settings-theme-card__icon" [appIcon]="download"></svg>
      }
      @if (active()) {
        <span class="settings-theme-card__check"><svg [appIcon]="checkmark"></svg></span>
      }
    </span>
    <span class="settings-theme-card__label">{{ option().label }}</span>
  `,
  styleUrl: "./styles/theme-card.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    type: "button",
    class: "settings-theme-card",
    "[class]": "modifier()",
    "[class.settings-theme-card--active]": "active()",
    "[attr.data-theme-id]": "option().id",
    "[attr.title]": "option().description",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeCard {
  readonly option = input.required<ThemeOption>();
  readonly active = input.required<boolean>();
  readonly palette = input<CatalogTheme["palette"]>();

  protected readonly checkmark = checkmark;
  protected readonly download = download;
  protected readonly chips = computed(() => themeChipStyle(this.option().id, this.palette()));
  protected readonly modifier = computed(() => {
    const { id } = this.option();
    return `settings-theme-card--${id.includes("/") ? "catalog" : id}`;
  });
}
