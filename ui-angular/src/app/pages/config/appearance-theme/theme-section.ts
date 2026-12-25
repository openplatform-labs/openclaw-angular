import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  viewChild,
} from "@angular/core";
import { nativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { formatThemeValidationError } from "@ui/pages/config/custom-theme-import.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import {
  createSettingsTargetId,
  createSettingsTargetReveal,
} from "../../../core/adapters/settings-target";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSegmented,
  type SettingsSegmentedOption,
} from "../../../shared/settings-kit/settings-segmented";
import { injectConfigProps, type ConfigPageProps } from "../appearance-preferences/config-props";
import { ConfigReadNotice } from "../appearance-preferences/config-read-notice";
import { serverUiPrefsScopeHint } from "../appearance-preferences/scope-hint";
import type { ConfigReadState } from "../shell/config-readiness";
import { createReadView } from "../shell/read-view";
import { AccentRow } from "./accent-row";
import { TabIconRow } from "./tab-icon-row";
import { ThemeCard } from "./theme-card";
import { ThemeImport } from "./theme-import";
import { createThemeSelection, type ThemeOption } from "./theme-selection";

registerEnglishCatalog(registerSettingsEnglish);

type ThemeMode = ConfigPageProps["themeMode"];

/** The theme with its colours, and the icon of the browser tab. */
@Component({
  selector: "app-theme-section",
  imports: [
    AccentRow,
    ConfigReadNotice,
    SettingsRow,
    SettingsSection,
    SettingsSegmented,
    TabIconRow,
    ThemeCard,
    ThemeImport,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [id]="id"
      [heading]="'configView.appearance.theme' | t"
      [description]="hint | t"
    >
      <ng-container ngProjectAs="[data-section-notice]">
        @if (selection.unavailable()) {
          <p class="settings-section__desc" role="status">
            {{ "configView.appearance.themeUnavailable" | t: { id: props().theme } }}
          </p>
        }
        @if (props().themeCatalog) {
          <app-config-read-notice [state]="catalog()" />
        }
      </ng-container>
      <app-settings-row setting="local.themeMode" stacked="narrow" [label]="'common.colorMode' | t">
        <app-settings-segmented
          [options]="modes()"
          [value]="props().themeMode"
          (reselect)="keepMode($event)"
          (valueChange)="props().setThemeMode($event)"
        />
      </app-settings-row>
      <div
        id="local.theme"
        class="settings-row settings-row--stacked"
        role="group"
        [attr.aria-label]="'configView.appearance.theme' | t"
      >
        <div class="settings-theme-grid">
          @for (option of selection.options(); track option.id) {
            <button
              appThemeCard
              [option]="option"
              [active]="option.id === selection.checked()"
              [palette]="props().themeCatalog?.palettes?.get(option.id)"
              [attr.aria-pressed]="
                option.id === 'custom' && !props().hasCustomTheme
                  ? null
                  : option.id === selection.checked()
              "
              (click)="choose(option)"
            ></button>
          }
        </div>
      </div>
      @if (importShown()) {
        <app-theme-import [name]="selection.importedName()" />
      }
      <app-accent-row [theme]="selection.presented().id" />
      <app-tab-icon-row />
      <p data-section-footer class="settings-section__desc settings-section__scope">
        {{ scope() }}
      </p>
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeSection {
  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.theme;
  protected readonly hint =
    nativeEmbedHost()?.platform === "ios"
      ? "configView.appearance.nativeIOSThemeHint"
      : "configView.appearance.chooseTheme";
  protected readonly selection = createThemeSelection(this.props);

  private readonly read = createReadView(
    () => {
      const { themeCatalog } = this.props();
      return themeCatalog?.read?.result ?? themeCatalog;
    },
    (catalog) => catalog?.error ?? null,
  );
  protected readonly catalog = computed((): ConfigReadState => {
    const failure = this.read().error ?? this.read().value;
    return failure
      ? {
          kind: "error",
          message: formatThemeValidationError(
            typeof failure === "string" ? new Error(failure) : failure,
          ),
          retry: this.props().onRetryThemeCatalog,
        }
      : { kind: "ready" };
  });

  protected readonly modes = computed((): SettingsSegmentedOption<ThemeMode>[] => [
    { value: "system", label: t("common.system") },
    { value: "light", label: t("common.light") },
    { value: "dark", label: t("common.dark") },
  ]);
  protected readonly scope = computed(() => {
    const { accentProvenance, themeModeProvenance, themeProvenance } = this.props();
    return serverUiPrefsScopeHint([themeProvenance, themeModeProvenance, accentProvenance]);
  });

  private readonly injector = inject(Injector);
  private readonly importer = viewChild(ThemeImport);
  private readonly wantsImport = computed(
    () => this.props().hasCustomTheme || this.props().customThemeImportExpanded,
  );
  private readonly linkedImport = createSettingsTargetReveal("local.theme");
  protected readonly importShown = computed(() => this.wantsImport() || this.linkedImport());

  constructor() {
    const target = createSettingsTargetId();
    afterNextRender(() => {
      // A link to a setting decides itself where the page goes.
      if (this.wantsImport() && !target()) this.importer()?.focusField();
    });
  }

  protected choose({ id }: ThemeOption): void {
    const { hasCustomTheme, onOpenCustomThemeImport, setTheme, theme } = this.props();
    if (id === "custom" && !hasCustomTheme) {
      onOpenCustomThemeImport();
      afterNextRender(() => this.importer()?.focusField(), { injector: this.injector });
      return;
    }
    const { themeOverridden, themeResetValue } = this.props();
    if (id !== theme || (id === themeResetValue && themeOverridden)) {
      setTheme(id);
    }
  }

  /** The mode of the server, chosen again, is no longer a choice of its own. */
  protected keepMode(mode: ThemeMode): void {
    const { setThemeMode, themeModeOverridden, themeModeResetValue } = this.props();
    if (themeModeOverridden && mode === themeModeResetValue) setThemeMode(mode);
  }
}
