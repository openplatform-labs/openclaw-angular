import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerSecretsStoreEnglish } from "@ui/i18n/locales/en-secrets-store.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SettingsPageHeader, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { SecretsPageStore } from "./state/secrets-page.store";
import { SecretsView } from "./view/secrets-view";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerSecretsStoreEnglish);

/** The secrets and environment values that the gateway keeps for a team. */
@Component({
  selector: "openclaw-secrets-page",
  imports: [SecretsView, SettingsPageHeader, SettingsWorkspace, TranslatePipe],
  providers: [SecretsPageStore],
  template: `
    <app-settings-page-header [heading]="'tabs.secrets' | t" [subtitle]="'secretsStore.hint' | t" />
    <app-settings-workspace>
      <app-secrets-view />
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecretsPage {
  readonly routeId = input.required<string>();

  private readonly store = inject(SecretsPageStore);

  constructor() {
    reportShellLayout(() => ({ settingsPage: true, settingsWide: true }));
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.store.reload(),
    });
  }
}
