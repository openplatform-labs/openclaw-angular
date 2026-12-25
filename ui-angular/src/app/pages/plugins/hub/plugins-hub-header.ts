import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PLUGINS_HUB_DOCS_URLS, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { HubPageHeader } from "../../../shared/settings-kit/hub-page-header";

registerEnglishCatalog(registerPluginManagementEnglish);

const LABELS = {
  plugins: "tabs.plugins",
  skills: "tabs.skills",
  "skill-workshop": "tabs.skillWorkshop",
  templates: "tabs.templates",
} as const satisfies Record<PluginsHubTab, string>;

/**
 * The header of the pages Plugins, Skills, Skill Workshop and Templates:
 *
 *     <app-plugins-hub-header active="skills" [tabs]="service.hubTabs()" (tabSelect)="go($event)">
 *       <button data-header-action appIconButton …></button>
 *     </app-plugins-hub-header>
 *
 * `[tabs]` is empty outside the native apps, where the sidebar has the four pages. The part below
 * gets `pluginsHubPanel(tab)` of ui/src/pages/plugins/plugins-hub.ts as its attributes.
 */
@Component({
  selector: "app-plugins-hub-header",
  imports: [HubPageHeader],
  template: `
    <app-hub-page-header
      class="plugins-hub-header"
      [active]="active()"
      [heading]="active() === 'plugins' ? pluginsTitle() : undefined"
      [subtitle]="subtitle()"
      [docsUrl]="docs[active()]"
      [wide]="wide()"
      [tabs]="strip()"
      (tabSelect)="tabSelect.emit($event)"
    >
      <ng-content select="[data-header-subtitle]" ngProjectAs="[data-header-subtitle]" />
      <ng-content select="[data-header-action]" ngProjectAs="[data-header-action]" />
    </app-hub-page-header>
  `,
  styleUrl: "./plugins-hub-header.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginsHubHeader {
  readonly active = input.required<PluginsHubTab>();
  readonly tabs = input<readonly PluginsHubTab[]>([]);
  /** Instead of the text of the route. */
  readonly subtitle = input<string>();
  readonly wide = input(false, { transform: flag });
  readonly tabSelect = output<PluginsHubTab>();

  protected readonly docs = PLUGINS_HUB_DOCS_URLS;
  protected readonly pluginsTitle = computed(() => t("tabs.plugins"));
  protected readonly strip = computed(() => {
    const tabs = this.tabs();
    return tabs.length > 0
      ? {
          id: "plugins",
          label: t("pluginsPage.hubTablistLabel"),
          items: tabs.map((value) => ({ value, label: t(LABELS[value]) })),
        }
      : undefined;
  });
}
