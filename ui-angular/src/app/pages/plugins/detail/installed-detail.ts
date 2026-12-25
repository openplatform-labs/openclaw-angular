import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsLink } from "../../../shared/carbon/elements/link";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsGroup, SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { PluginSettingsEditor } from "../settings/settings-editor-view";
import { PluginsPageService } from "../state/plugins-page.service";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import { PluginDetailBreadcrumb } from "./breadcrumb";
import { PluginInstalledOverview } from "./installed-overview";
import { PluginNotices } from "./plugin-notices";
import { PluginRetryError } from "./retry-error";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The page of an installed plugin: its overview, or its settings. */
@Component({
  selector: "app-plugin-installed-detail",
  imports: [
    CdsLink,
    PluginDetailBreadcrumb,
    PluginInstalledOverview,
    PluginNotices,
    PluginRetryError,
    PluginSettingsEditor,
    SettingsEmpty,
    SettingsGroup,
    SettingsPage,
    SettingsSection,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <app-settings-page [wide]="!!plugin()?.installed">
      @if (!inventory()) {
        @if (!page().gateway.connected) {
          <app-settings-section>
            <app-settings-empty live [message]="'pluginsPage.connectToManage' | t" />
          </app-settings-section>
        } @else if (state().error; as error) {
          <app-plugin-retry-error [error]="error" (retry)="page().refreshCatalog()" />
        } @else {
          <app-settings-group><app-settings-skeleton [rows]="5" /></app-settings-group>
        }
      } @else if (!plugin()?.installed) {
        <cds-link
          class="plugins-settings-back"
          [href]="detail.backHref()"
          (click)="followBack($event)"
          >{{ detail.backLabel() }}</cds-link
        >
        <app-settings-empty [message]="'pluginsPage.pluginNotFound' | t" />
      } @else if (state().installedDetailTab === "configuration") {
        <app-plugin-notices [page]="page()" [pluginId]="pluginId()" />
        @if (view().canReadSettings()) {
          <openclaw-plugin-settings-editor [page]="page()" [view]="view()" />
        } @else {
          <app-plugin-detail-breadcrumb
            [name]="'pluginsPage.detailSettings' | t"
            [backHref]="detail.backHref()"
            [backLabel]="plugin()?.name ?? pluginId()"
            (back)="view().back()"
          />
          <app-settings-section>
            <app-settings-empty [message]="'configView.readRestricted' | t" />
          </app-settings-section>
        }
      } @else {
        <app-plugin-installed-overview [page]="page()" [view]="view()" [pluginId]="pluginId()" />
      }
    </app-settings-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginInstalledDetail {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();

  protected readonly detail = inject(PluginsPageService).detail;
  protected readonly state = computed(() => this.page().read(), { equal: () => false });
  protected readonly pluginId = computed(() => this.state().detail?.pluginId ?? "");
  protected readonly inventory = computed(() => this.state().result);
  protected readonly plugin = computed(() =>
    this.inventory()?.plugins.find(({ id }) => id === this.pluginId()),
  );

  protected followBack(event: MouseEvent): void {
    handleNavigationClick(event, () => this.view().back());
  }
}
