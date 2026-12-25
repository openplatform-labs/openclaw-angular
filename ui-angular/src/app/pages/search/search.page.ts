import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { RetryAction } from "../../shared/settings-kit/links";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsEmpty, SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { SearchPageStore } from "./state/search-page.store";
import { SearchAdvanced } from "./view/search-advanced";
import { SearchGeneral } from "./view/search-general";
import { SearchHealth } from "./view/search-health";
import { SearchProviders } from "./view/search-providers";
import { SearchRoute } from "./view/search-route";

registerEnglishCatalog(registerPluginManagementEnglish);
registerEnglishCatalog(registerRouteSubtitlesEnglish);
registerEnglishCatalog(registerSettingsEnglish);

/** How agents search the web. */
@Component({
  selector: "openclaw-search-page",
  imports: [
    InlineAlert,
    RetryAction,
    SearchAdvanced,
    SearchGeneral,
    SearchHealth,
    SearchProviders,
    SearchRoute,
    SettingsEmpty,
    SettingsPage,
    SettingsPageHeader,
    SettingsSkeleton,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [SearchPageStore],
  template: `
    <app-settings-page-header [heading]="'tabs.search' | t" [subtitle]="'subtitles.search' | t" />
    <app-settings-workspace>
      <app-settings-page>
        @if (!store.gateway.connected()) {
          <app-settings-empty live [message]="'searchPage.offline' | t" />
        }
        @if (store.loadFailure(); as failure) {
          <app-inline-alert tone="danger" [heading]="'searchPage.statusFailedTitle' | t">
            {{ failure }}
            <app-retry-action data-alert-action (retry)="store.load()" />
          </app-inline-alert>
        } @else if (store.loading() && !store.status()) {
          <app-settings-skeleton [rows]="4" />
        }
        @if (store.configFailure(); as failure) {
          <app-inline-alert tone="danger" [heading]="failure.title">
            {{ failure.description }}
            <app-retry-action data-alert-action (retry)="store.retryConfig()" />
          </app-inline-alert>
        }
        <!-- Another connection gets new fields: a draft for the old one must not reach it. -->
        @for (scope of scopes(); track scope) {
          <app-search-general />
          <app-search-route />
          <app-search-health />
          <app-search-providers />
          <app-search-advanced />
        }
      </app-settings-page>
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage {
  readonly routeId = input.required<string>();

  protected readonly store = inject(SearchPageStore);
  protected readonly scopes = computed(() => {
    const scope = this.store.scope();
    return scope && this.store.status() ? [scope] : [];
  });

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.store.load(),
    });
  }
}
