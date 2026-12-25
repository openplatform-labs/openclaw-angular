import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import tools from "@carbon/icons/es/tools/32.js";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { en } from "@ui/i18n/locales/en.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { PanelEmptyState } from "../panel/empty-state";
import { SettingsPageHeader, SettingsWorkspace } from "../settings-kit/settings-page";
import { Button } from "./button";

/** Not in ui/src, which has every page. scripts/prepare/own-translations.ts has the languages. */
function registerUnavailablePageEnglish(): void {
  Object.assign(en, {
    unavailablePage: {
      title: "Not available in this version",
      description: "This version of the Control UI does not include {page} yet.",
    },
  });
}

registerEnglishCatalog(registerUnavailablePageEnglish);

/**
 * The whole page for an address that this version cannot show, with a way back to the chat:
 *
 *     <app-unavailable-page [heading]="'tabs.workboard' | t" />
 *
 * More ways out go between the tags, as `<a appButton data-panel-action>`.
 */
@Component({
  selector: "app-unavailable-page",
  imports: [Button, PanelEmptyState, SettingsPageHeader, SettingsWorkspace, TranslatePipe],
  template: `
    <app-settings-page-header [heading]="heading()" />
    <app-settings-workspace fillHeight>
      <app-panel-empty-state
        [icon]="icon"
        [heading]="problem() ?? ('unavailablePage.title' | t)"
        [description]="description() ?? ('unavailablePage.description' | t: { page: heading() })"
      >
        <ng-content select="[data-panel-action]" ngProjectAs="[data-panel-action]" />
        <a appButton data-app-route data-panel-action kind="tertiary" [href]="chatHref">{{
          "routeNotFound.goToChat" | t
        }}</a>
      </app-panel-empty-state>
    </app-settings-workspace>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnavailablePage {
  /** The name of the page. */
  readonly heading = input.required<string>();
  /** What is wrong, when it is not that this version lacks the page. */
  readonly problem = input<string>();
  readonly description = input<string>();

  protected readonly icon = tools;
  protected readonly chatHref = pathForRoute("chat", inject(CONTROL_UI_BASE_PATH));
}
