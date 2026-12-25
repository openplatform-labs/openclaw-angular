import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import eyedropper from "@carbon/icons/es/eyedropper/16.js";
import reset from "@carbon/icons/es/reset/16.js";
import { controlUiAccentInk } from "@ui/app/accent-contrast.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { themeChipStyle } from "./theme-chips";

registerEnglishCatalog(registerSettingsEnglish);

const PRESETS = [
  { id: "claw", hex: "#ff5c5c" },
  { id: "coral", hex: "#ff8066" },
  { id: "amber", hex: "#f5b942" },
  { id: "mint", hex: "#52c99a" },
  { id: "teal", hex: "#35b9b0" },
  { id: "blue", hex: "#5b9cf6" },
  { id: "violet", hex: "#a78bfa" },
  { id: "pink", hex: "#f472b6" },
  { id: "slate", hex: "#8795a8" },
] as const;

/** The accent colour: the one of the theme, one of ours, or any other. */
@Component({
  selector: "app-accent-row",
  imports: [IconDirective, SettingsRow, TranslatePipe],
  template: `
    <app-settings-row
      setting="local.accent"
      stacked="narrow"
      [label]="'configView.appearance.accent' | t"
    >
      <span data-row-description id="settings-accent-status">{{ status() }}</span>
      <div class="settings-accent-swatches">
        @let defaultLabel = "configView.appearance.accents.default" | t;
        <button
          type="button"
          data-accent-preset="default"
          class="settings-accent-swatch"
          [class]="themeClass()"
          [class.settings-accent-swatch--active]="isDefault()"
          [style]="defaultStyle()"
          [attr.aria-label]="defaultLabel"
          [attr.aria-pressed]="isDefault()"
          [attr.title]="defaultLabel"
          (click)="props().setAccent(undefined)"
        >
          @if (isDefault()) {
            <svg [appIcon]="checkmark"></svg>
          } @else {
            <svg class="settings-accent-swatch__reset" [appIcon]="reset"></svg>
          }
        </button>
        @for (preset of presets; track preset.id) {
          @let selected = !isDefault() && preset.hex === props().accent;
          @let label = "configView.appearance.accents." + preset.id | t;
          <button
            type="button"
            class="settings-accent-swatch"
            [class.settings-accent-swatch--active]="selected"
            [style.--settings-accent-swatch]="preset.hex"
            [style.--settings-accent-swatch-ink]="ink(preset.hex)"
            [attr.data-accent-preset]="preset.id"
            [attr.aria-label]="label"
            [attr.aria-pressed]="selected"
            [attr.title]="label"
            (click)="props().setAccent(preset.hex)"
          >
            @if (selected) {
              <svg [appIcon]="checkmark"></svg>
            }
          </button>
        }
        <span
          class="settings-accent-swatch settings-accent-swatch--custom"
          [class.settings-accent-swatch--active]="isCustom()"
          [style.--settings-accent-swatch]="color()"
          [style.--settings-accent-swatch-ink]="ink(color())"
        >
          <input
            #picker
            type="color"
            class="settings-accent-swatch__input"
            data-accent-custom
            aria-describedby="settings-accent-status"
            [attr.aria-label]="'configView.appearance.customAccent' | t"
            [attr.title]="'configView.appearance.customAccent' | t"
            [value]="color()"
            (input)="props().setAccent(picker.value)"
          />
          <svg class="settings-accent-swatch__picker" [appIcon]="eyedropper"></svg>
        </span>
      </div>
    </app-settings-row>
  `,
  styleUrl: "./styles/accent.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[id]": "id", "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccentRow {
  /** The theme whose own accent is the default. */
  readonly theme = input.required<string>();

  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.accent;
  protected readonly presets = PRESETS;
  protected readonly checkmark = checkmark;
  protected readonly eyedropper = eyedropper;
  protected readonly reset = reset;
  protected readonly ink = controlUiAccentInk;

  private readonly ofTheme = computed(() => this.props().accent === "theme");
  private readonly chosen = computed(() => {
    const { accent } = this.props();
    return accent === "theme" ? undefined : accent;
  });
  protected readonly color = computed(() => this.chosen() ?? PRESETS[0].hex);
  protected readonly isDefault = computed(() => {
    const { accent, accentResetValue } = this.props();
    return accent === accentResetValue || (this.ofTheme() && accentResetValue === undefined);
  });
  private readonly preset = computed(() =>
    this.isDefault() ? undefined : PRESETS.find(({ hex }) => hex === this.props().accent),
  );
  protected readonly isCustom = computed(
    () => !this.isDefault() && Boolean(this.chosen()) && !this.preset(),
  );
  protected readonly status = computed(() =>
    this.isCustom()
      ? t("configView.appearance.customAccent")
      : t(`configView.appearance.accents.${this.preset()?.id ?? "default"}`),
  );
  protected readonly themeClass = computed(
    () => `settings-accent-theme--${this.theme().includes("/") ? "custom" : this.theme()}`,
  );
  protected readonly defaultStyle = computed(() => {
    const { accentResetValue } = this.props();
    const theme = this.theme();
    return {
      ...themeChipStyle(theme.includes("/") ? "custom" : theme),
      "--settings-accent-swatch":
        accentResetValue && accentResetValue !== "theme"
          ? accentResetValue
          : "var(--theme-chip-accent)",
    };
  });
}
