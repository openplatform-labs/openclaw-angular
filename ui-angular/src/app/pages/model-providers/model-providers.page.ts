import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import { registerProviderUsageEnglish } from "@ui/i18n/locales/en-provider-usage.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LearnMoreLink } from "../../shared/settings-kit/links";
import { SettingsPageHeader, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { ROUTE_PAGE, type RoutePageStatus } from "../../shell/outlet/route-page";
import { ModelProvidersPageService } from "./state/model-providers-page.service";
import { ProvidersBody } from "./view/providers-body";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerProviderUsageEnglish);
registerEnglishCatalog(registerModelSetupEnglish);
registerRouteSubtitlesEnglish();

/** Providers with their accounts and keys, the default models, and models that run locally. */
@Component({
  selector: "app-model-providers-page",
  imports: [LearnMoreLink, ProvidersBody, SettingsPageHeader, SettingsWorkspace, TranslatePipe],
  providers: [ModelProvidersPageService],
  template: `
    <app-settings-page-header [heading]="'routeTitles.modelProviders' | t">
      <span data-page-subtitle
        >{{ "subtitles.modelProviders" | t }} <app-learn-more-link [url]="docs"
      /></span>
    </app-settings-page-header>
    <app-settings-workspace>
      <!-- A new state for the first run brings new views. -->
      @for (page of pages(); track page) {
        @if (service.view(); as view) {
          <app-providers-body [page]="page" [view]="view" />
        }
      }
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelProvidersPage {
  readonly routeId = input.required<string>();

  protected readonly docs = "https://docs.openclaw.ai/concepts/model-providers";
  protected readonly service = inject(ModelProvidersPageService);
  protected readonly pages = computed(() => {
    const page = this.service.page();
    return page ? [page] : [];
  });

  constructor() {
    const route = inject(ROUTE_PAGE, { optional: true });
    route?.connect({
      status: computed((): RoutePageStatus => {
        route.location();
        const error = this.service.routeError();
        return error === null ? { kind: "ready" } : { kind: "error", error };
      }),
      reload: () => this.service.reloadRoute(),
    });
  }
}
