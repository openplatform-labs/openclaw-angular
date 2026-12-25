import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { SUPPORTED_LOCALES, type Locale } from "@ui/i18n/index.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { injectConfigProps } from "./config-props";

registerEnglishCatalog(registerSettingsEnglish);

const SYSTEM = "system";

function languageLabel(locale: Locale): string {
  const key = locale.replace(/-([a-zA-Z])/g, (_, character: string) => character.toUpperCase());
  return t(`languages.${key}`);
}

/** The language of the interface. */
@Component({
  selector: "app-language-row",
  imports: [SelectPicker, SettingsRow, TranslatePipe],
  template: `
    <app-settings-row setting="local.locale" [label]="'quickSettings.language' | t">
      <openclaw-select-picker
        [label]="'quickSettings.language' | t"
        [options]="options()"
        [value]="props().localeOverride ?? system"
        [showOptionTooltips]="false"
        (valueChange)="choose($event)"
      />
    </app-settings-row>
  `,
  host: { "[id]": "id", "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanguageRow {
  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.language;
  protected readonly system = SYSTEM;
  protected readonly options = computed(() => [
    {
      value: SYSTEM,
      label: `${t("common.system")} (${languageLabel(this.props().systemLocale)})`,
    },
    ...SUPPORTED_LOCALES.map((value) => ({ value, label: languageLabel(value) })),
  ]);

  protected choose(value: string): void {
    this.props().onLocaleChange(SUPPORTED_LOCALES.find((locale) => locale === value));
  }
}
