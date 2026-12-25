import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { isProviderReady } from "@ui/pages/search/search-config.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsStatus,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";
import { SearchPageStore, type SearchProvider } from "../state/search-page.store";
import { SearchProviderSetup } from "./search-provider-setup";

function setupState(provider: SearchProvider): string {
  if (!provider.installed) return t("searchPage.pluginMissing");
  if (!provider.available) return t("searchPage.pluginUnavailable");
  return t(provider.configured ? "searchPage.configured" : "searchPage.needsSetup");
}

/** Every search provider that the gateway knows. One of them at a time opens its setup. */
@Component({
  selector: "app-search-providers",
  imports: [SearchProviderSetup, SettingsNavRow, SettingsSection, SettingsStatus, TranslatePipe],
  template: `
    <app-settings-section
      [heading]="'searchPage.setup' | t"
      [description]="'searchPage.setupHint' | t"
    >
      @for (row of rows(); track row.provider.id) {
        <button
          appSettingsNavRow
          class="search-provider"
          [setting]="row.setting"
          [label]="row.provider.label"
          [description]="row.open ? row.provider.hint : null"
          [attr.aria-expanded]="row.open"
          [attr.aria-controls]="row.open ? row.setupId : null"
          (navigate)="store.toggleProvider(row.provider.id)"
        >
          <app-settings-status [kind]="row.kind" [label]="row.state" />
        </button>
        @if (row.open) {
          <app-search-provider-setup
            role="group"
            [id]="row.setupId"
            [attr.aria-label]="row.provider.label"
            [provider]="row.provider"
          />
        }
      }
      <button
        appSettingsNavRow
        setting="search.moreProviders"
        [label]="'searchPage.moreProviders' | t"
        [description]="'searchPage.moreProvidersHint' | t"
        (navigate)="store.openPlugins()"
      ></button>
    </app-settings-section>
  `,
  styleUrl: "../search.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchProviders {
  protected readonly store = inject(SearchPageStore);

  protected readonly rows = computed(() => {
    getLocale();
    const open = this.store.openProvider();
    return this.store.providers().map((provider) => {
      const kind: SettingsStatusKind = isProviderReady(provider)
        ? "ok"
        : this.store.inUse(provider.id)
          ? "warn"
          : "muted";
      return {
        provider,
        kind,
        open: provider.id === open,
        setting: `search.providers.${provider.id}` as const,
        setupId: `search-setup-${provider.id}`,
        state: setupState(provider),
      };
    });
  });
}
