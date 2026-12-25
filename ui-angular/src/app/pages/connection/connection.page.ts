import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LearnMoreLink } from "../../shared/settings-kit/links";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { ConnectionPageStore } from "./state/connection-page.store";
import { ConnectionAccess } from "./view/connection-access";
import { ConnectionActivity } from "./view/connection-activity";
import { ConnectionBrowser } from "./view/connection-browser";
import { ConnectionHost } from "./view/connection-host";

registerEnglishCatalog(registerRouteSubtitlesEnglish);
registerEnglishCatalog(registerSettingsEnglish);

/** Which gateway this browser uses, and how the connection and the gateway are doing. */
@Component({
  selector: "openclaw-connection-page",
  imports: [
    ConnectionAccess,
    ConnectionActivity,
    ConnectionBrowser,
    ConnectionHost,
    LearnMoreLink,
    SettingsPage,
    SettingsPageHeader,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [ConnectionPageStore],
  template: `
    <app-settings-page-header [heading]="'tabs.connection' | t">
      <ng-container data-page-subtitle>
        {{ "subtitles.connection" | t }} <app-learn-more-link [url]="docsUrl" />
      </ng-container>
    </app-settings-page-header>
    <app-settings-workspace>
      <app-settings-page>
        <app-connection-access />
        <app-connection-browser />
        <app-connection-activity />
        <app-connection-host />
      </app-settings-page>
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionPage {
  readonly routeId = input.required<string>();

  protected readonly docsUrl = "https://docs.openclaw.ai/gateway/remote";

  constructor() {
    const store = inject(ConnectionPageStore);
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The sections show by themselves what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => store.refresh(),
    });
  }
}
