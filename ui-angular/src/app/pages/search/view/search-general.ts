import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchPageStore } from "../state/search-page.store";

/** Whether agents search the web, and with which provider. */
@Component({
  selector: "app-search-general",
  imports: [InlineAlert, SettingsSection, SettingsSelectRow, SettingsToggleRow, TranslatePipe],
  template: `
    <app-settings-section [description]="'searchPage.scopeHint' | t">
      @if (!store.canEdit()) {
        <app-inline-alert data-section-notice tone="info" role="note">{{
          "searchPage.readOnly" | t
        }}</app-inline-alert>
      }
      <app-settings-toggle-row
        setting="tools.web.search.enabled"
        [label]="'searchPage.enabled' | t"
        [description]="'searchPage.enabledHint' | t"
        [checked]="store.enabled()"
        [disabled]="store.settingsDisabled() && store.saving() !== 'enabled'"
        [status]="store.saving() === 'enabled' ? 'saving' : null"
        [accept]="keepValue"
        (act)="store.setEnabled($event)"
      />
      <app-settings-select-row
        setting="tools.web.search.provider"
        [label]="'searchPage.provider' | t"
        [description]="'searchPage.automaticHint' | t"
        [options]="providers()"
        [value]="store.configuredProvider()"
        [disabled]="store.settingsDisabled() && store.saving() !== 'provider'"
        [status]="store.saving() === 'provider' ? 'saving' : null"
        [accept]="choose"
      />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchGeneral {
  protected readonly store = inject(SearchPageStore);

  protected readonly providers = computed(() => {
    getLocale();
    const providers = this.store.providers().map(({ id, label }) => ({ value: id, label }));
    const configured = this.store.configuredProvider();
    return [
      { value: "", label: t("searchPage.automatic") },
      ...providers,
      // A provider that this gateway does not know stays visible.
      ...(configured && !providers.some(({ value }) => value === configured)
        ? [{ value: configured, label: configured }]
        : []),
    ];
  });

  /** The configuration says what the controls show, so a refused change does not stay. */
  protected readonly keepValue = (): boolean => false;
  protected readonly choose = (provider: string): boolean => {
    this.store.chooseProvider(provider);
    return false;
  };
}
