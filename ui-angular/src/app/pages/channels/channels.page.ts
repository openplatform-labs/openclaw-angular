import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LearnMoreLink } from "../../shared/settings-kit/links";
import { SettingsPageHeader, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { ChannelsView } from "./hub/channels-view";
import { CHANNELS_DOCS_URL } from "./state/channels-page-state";
import { ChannelsPageService } from "./state/channels-page.service";

registerEnglishCatalog(registerSettingsEnglish);

/** The messaging apps that reach the agent, and the people who want to reach it through them. */
@Component({
  selector: "openclaw-channels-page",
  imports: [ChannelsView, LearnMoreLink, SettingsPageHeader, SettingsWorkspace, TranslatePipe],
  providers: [ChannelsPageService],
  template: `
    <app-settings-page-header [heading]="'tabs.channels' | t">
      <app-learn-more-link data-page-subtitle [url]="docsUrl" />
    </app-settings-page-header>
    <app-settings-workspace>
      <app-channels-view [view]="page.props()" />
    </app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelsPage {
  readonly routeId = input.required<string>();

  protected readonly page = inject(ChannelsPageService);
  protected readonly docsUrl = CHANNELS_DOCS_URL;

  constructor() {
    // While the channels load there is no settings page yet, and the heading would move.
    reportShellLayout(() => ({ settingsPage: true }));
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.page.props().onRefresh(false),
    });
  }
}
