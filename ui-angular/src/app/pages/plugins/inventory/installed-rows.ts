import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { pathForPluginSettings } from "@ui/app-route-paths.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { progressiveList } from "../../../shared/config-form/progressive-list";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { PluginArtTile } from "../detail/art-tile";
import { PluginStateWord } from "../parts/plugin-card-parts";
import { PluginCompatibilityNotices, PluginRowMessageView } from "../parts/plugin-row-message";
import { pluginRowKey } from "../state/plugin-row-message";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The installed plugins by name. Each row leads to the settings of its plugin. */
@Component({
  selector: "app-installed-plugin-rows",
  imports: [
    IconDirective,
    PluginArtTile,
    PluginCompatibilityNotices,
    PluginRowMessageView,
    PluginStateWord,
    SettingsEmpty,
    SettingsGroup,
    TranslatePipe,
  ],
  templateUrl: "./installed-rows.html",
  styleUrls: ["../../../shared/settings-kit/styles/row.css", "./installed-rows.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstalledPluginRows {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();

  protected readonly visible = progressiveList(() => this.view().installed.rows(), {
    initial: 20,
    batch: 200,
    enabled: () => true,
  });
  protected readonly rowKey = pluginRowKey;
  protected readonly chevron = chevronRight;

  protected href(pluginId: string): string {
    return pathForPluginSettings(pluginId, this.page().context.basePath);
  }

  protected follow(event: MouseEvent, pluginId: string): void {
    handleNavigationClick(event, () => this.view().openSettings(pluginId));
  }

  /** The whole row is a target. Its links and buttons keep their own action. */
  protected openFrom(event: Event, pluginId: string): void {
    const { target } = event;
    if (!(
      target instanceof Element && target.closest("button, a, cds-button, cds-link, summary")
    )) {
      this.view().openSettings(pluginId);
    }
  }
}
