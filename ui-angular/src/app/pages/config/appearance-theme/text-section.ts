import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { normalizeTextScale, TEXT_SCALE_STOPS, type TextScaleStop } from "@ui/app/settings.ts";
import { normalizeTerminalFontFamily } from "@ui/app/terminal-font.ts";
import {
  loadTypefaceSpecimens,
  normalizeTypefaceOverride,
  resolveTypefaces,
  type TypefaceId,
  TYPEFACES,
} from "@ui/app/typography.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { themeBranding } from "../../../shared/brand/theme-branding";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { LanguageRow } from "../appearance-preferences/language-row";
import { serverUiPrefsScopeHint } from "../appearance-preferences/scope-hint";
import { TextPreferenceRow } from "../appearance-preferences/text-preference-row";
import { createThemeSelection } from "./theme-selection";

registerEnglishCatalog(registerSettingsEnglish);

const SCALE_NAMES: Record<TextScaleStop, string> = {
  90: "configView.textSizes.small",
  100: "configView.textSizes.default",
  110: "configView.textSizes.large",
  125: "configView.textSizes.xl",
  140: "configView.textSizes.xxl",
};
const OF_THEME = "theme";

function typefaceLabel(face: TypefaceId): string {
  return face === "system" ? t("configView.appearance.fonts.system") : TYPEFACES[face].label;
}

/** The language, the size of the text and its type faces. */
@Component({
  selector: "app-text-section",
  imports: [
    LanguageRow,
    SelectPicker,
    SettingsRow,
    SettingsSection,
    SettingsSegmented,
    TextPreferenceRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [id]="ids.typography"
      [heading]="'configView.appearance.languageAndText' | t"
    >
      <app-language-row />
      <div [id]="ids.textSize">
        <app-settings-row
          setting="local.textScale"
          stacked="narrow"
          [label]="'configView.appearance.textSize' | t"
          [description]="'quickSettings.personal.browserOnly' | t"
        >
          <app-settings-segmented
            [options]="scales()"
            [value]="scale()"
            (valueChange)="setScale($event)"
          />
        </app-settings-row>
      </div>
      @for (slot of slots; track slot.name) {
        @let label = slot.label | t;
        <app-settings-row stacked="narrow" [setting]="slot.setting" [label]="label">
          <openclaw-select-picker
            class="typeface-picker"
            [triggerId]="'settings-font-' + slot.name"
            [label]="label"
            [options]="faces()[slot.name]"
            [value]="(slot.name === 'ui' ? props().fontUi : props().fontChat) ?? ofTheme"
            (opened)="loadSpecimens()"
            (valueChange)="setFace(slot.name, $event)"
          />
        </app-settings-row>
      }
      <app-text-preference-row
        data-settings-terminal-font
        setting="local.terminalFontFamily"
        [label]="'configView.appearance.fonts.terminal' | t"
        [description]="terminalHint()"
        [placeholder]="'configView.appearance.fonts.terminalDefault' | t"
        [resetLabel]="'configView.appearance.fonts.terminalReset' | t"
        [invalidMessage]="'configView.appearance.fonts.terminalInvalid' | t"
        [maxLength]="100"
        [normalize]="normalizeTerminalFont"
        [value]="props().terminalFontFamily"
        (valueChange)="props().setTerminalFontFamily($event)"
      />
      <div class="settings-row settings-row--stacked" data-settings-info>
        <div class="preview__caption">
          {{
            "configView.appearance.fonts.brandedPreviewCaption" | t: { brand: branding().brandName }
          }}
        </div>
        <p class="preview__prose">{{ "configView.appearance.fonts.previewProse" | t }}</p>
        <code class="preview__code">{{ "configView.appearance.fonts.previewCode" | t }}</code>
      </div>
      <p data-section-footer class="settings-section__desc settings-section__scope">
        {{ scope() }}
      </p>
    </app-settings-section>
  `,
  styleUrl: "./styles/text-section.css",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TextSection {
  protected readonly props = injectConfigProps();
  protected readonly ids = APPEARANCE_SETTINGS_TARGET_IDS;
  protected readonly ofTheme = OF_THEME;
  protected readonly normalizeTerminalFont = normalizeTerminalFontFamily;
  protected readonly loadSpecimens = loadTypefaceSpecimens;
  protected readonly branding = themeBranding();
  protected readonly slots = [
    { name: "ui", setting: "local.fontUi", label: "configView.appearance.fonts.ui" },
    { name: "chat", setting: "local.fontChat", label: "configView.appearance.fonts.chat" },
  ] as const;

  private readonly theme = createThemeSelection(this.props).presented;
  protected readonly scale = computed(() => String(this.props().textScale));
  protected readonly scales = computed(() =>
    TEXT_SCALE_STOPS.map((stop) => ({
      value: String(stop),
      label: `${stop}%`,
      title: t(SCALE_NAMES[stop]),
    })),
  );
  protected readonly faces = computed(() => {
    const { id, label: theme } = this.theme();
    const defaults = resolveTypefaces(id);
    const all = Object.entries(TYPEFACES).map(([value, { stack }]) => ({
      value,
      label: typefaceLabel(normalizeTypefaceOverride(value) ?? "system"),
      description: t(`configView.appearance.fontNotes.${value}`),
      labelStyle: `font-family: ${stack}`,
    }));
    const options = (face: TypefaceId) => [
      {
        value: OF_THEME,
        label: t("configView.appearance.fonts.themeDefault"),
        description: t("configView.appearance.fonts.themeFace", {
          theme,
          face: typefaceLabel(face),
        }),
        labelStyle: `font-family: ${TYPEFACES[face].stack}`,
      },
      ...all,
    ];
    return { ui: options(defaults.ui), chat: options(defaults.chat) };
  });
  protected readonly terminalHint = computed(() =>
    [
      t("configView.appearance.fonts.terminalHint"),
      t("configView.appearance.fonts.terminalLigatures"),
      t("quickSettings.personal.browserOnly"),
    ].join(" "),
  );
  protected readonly scope = computed(() => {
    const { fontChatProvenance, fontUiProvenance, localeProvenance } = this.props();
    return serverUiPrefsScopeHint([localeProvenance, fontUiProvenance, fontChatProvenance]);
  });

  protected setScale(value: string): void {
    this.props().setTextScale(normalizeTextScale(Number(value)));
  }

  protected setFace(slot: "ui" | "chat", value: string): void {
    const { setFontChat, setFontUi } = this.props();
    (slot === "ui" ? setFontUi : setFontChat)(normalizeTypefaceOverride(value));
  }
}
