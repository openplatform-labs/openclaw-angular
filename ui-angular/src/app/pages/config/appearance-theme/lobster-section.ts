import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { resolveThemeBranding } from "@openclaw/gateway-protocol/theme-builtin-branding";
import { BUILTIN_THEMES } from "@openclaw/gateway-protocol/theme-builtins";
import { previewLobsterChirp } from "@ui/components/lobster-pet-audio.ts";
import { LOBSTER_PET_PALETTES } from "@ui/components/lobster-pet-palettes.ts";
import { registerPreferencesEnglish } from "@ui/i18n/locales/en-preferences.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { projectLobsterdex } from "@ui/lib/reactive/events-browser.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { LocalToggleRow } from "../../../shared/settings-kit/local-toggle-row";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { injectConfigProps } from "../appearance-preferences/config-props";

registerEnglishCatalog(registerPreferencesEnglish);
registerEnglishCatalog(registerSettingsEnglish);

/** The lobster that visits, in themes that have one. */
@Component({
  selector: "app-lobster-section",
  imports: [LocalToggleRow, SettingsNavRow, SettingsSection, TranslatePipe],
  template: `
    @if (branding().lobsterdex) {
      <app-settings-section [heading]="'configView.appearance.tabIcon.lobster' | t">
        <app-local-toggle-row
          preference="lobsterPetVisits"
          [label]="'quickSettings.appearance.lobsterVisits' | t"
          [description]="
            (props().lobsterPetVisits
              ? 'quickSettings.appearance.lobsterVisitsOn'
              : 'quickSettings.appearance.lobsterVisitsOff'
            ) | t
          "
        >
          @if (hiddenBy(); as theme) {
            <span data-row-description
              ><br />{{ "quickSettings.appearance.lobsterVisitsThemeHidden" | t: { theme } }}</span
            >
          }
        </app-local-toggle-row>
        <app-local-toggle-row
          preference="lobsterPetSounds"
          [label]="'quickSettings.appearance.lobsterSounds' | t"
          [description]="
            (props().lobsterPetSounds
              ? 'quickSettings.appearance.lobsterSoundsOn'
              : 'quickSettings.appearance.lobsterSoundsOff'
            ) | t
          "
          (act)="$event ? previewSound() : null"
        />
        @if (props().lobsterdexHref; as href) {
          <a
            appSettingsNavRow
            class="lobsterdex__open"
            setting="appearance.lobsterdex"
            [href]="href"
            [label]="'quickSettings.appearance.lobsterdex' | t"
            [description]="'quickSettings.appearance.lobsterdexSeen' | t: { seen: seen(), total }"
            (navigate)="props().onOpenLobsterdex()"
          ></a>
        }
      </app-settings-section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LobsterSection {
  protected readonly props = injectConfigProps();
  protected readonly previewSound = previewLobsterChirp;
  protected readonly total = String(LOBSTER_PET_PALETTES.length);

  private readonly theme = computed(() => {
    const { theme, themeCatalog } = this.props();
    return [...BUILTIN_THEMES, ...(themeCatalog?.themes ?? [])].find(({ id }) => id === theme);
  });
  protected readonly branding = computed(() => resolveThemeBranding(this.theme()));
  /** The name of a theme that keeps the lobster away. */
  protected readonly hiddenBy = computed(() => {
    if (this.branding().mascot !== "none") {
      return null;
    }
    const theme = this.theme();
    return theme?.source === "builtin"
      ? t(`configView.themes.${theme.id}.label`)
      : (theme?.name ?? this.props().theme);
  });
  private readonly found = projectLobsterdex();
  protected readonly seen = computed(() => {
    const found = this.found.read();
    return String(LOBSTER_PET_PALETTES.filter(({ id }) => found.has(id)).length);
  });
}
