import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { HubTabs } from "../../../shared/settings-kit/hub-tabs";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { SearchField } from "../../../shared/ui/search-field";
import { PluginRetryError } from "../detail/retry-error";
import { advancedSettings } from "../plugins-mounts";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import type { PluginSettingsTab } from "../state/settings-types";
import { InstalledPluginRows } from "./installed-rows";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The settings of plugins: the installed ones, and what applies to all of them. */
@Component({
  selector: "app-plugin-settings-inventory",
  imports: [
    ChatImportBoundary,
    HubTabs,
    InstalledPluginRows,
    PluginRetryError,
    SearchField,
    SettingsEmpty,
    SettingsGroup,
    SettingsPage,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <app-settings-page>
      <app-hub-tabs
        id="plugin-settings"
        variant="sub"
        [label]="'pluginsPage.settingsTabs' | t"
        [tabs]="tabs()"
        [active]="page().settingsTab()"
        (tabSelect)="view().selectSettingsTab($event)"
      />
      <div
        id="plugin-settings-panel"
        role="tabpanel"
        [attr.aria-labelledby]="'plugin-settings-tab-' + page().settingsTab()"
      >
        @if (page().settingsTab() === "installed") {
          <app-search-field
            class="plugins-settings-search"
            size="md"
            [label]="'pluginsPage.searchInstalled' | t"
            [query]="view().installed.query()"
            (queryChange)="view().installed.setQuery($event)"
          />
          @if (error(); as error) {
            <app-plugin-retry-error [error]="error" (retry)="page().refreshCatalog()" />
          }
          @if (hasInventory()) {
            <app-installed-plugin-rows [page]="page()" [view]="view()" />
          } @else if (!error()) {
            <app-settings-group>
              @if (!page().gateway.connected) {
                <app-settings-empty [message]="'pluginsPage.connectToManage' | t" />
              } @else if (page().loading) {
                <app-settings-skeleton [rows]="4" />
              } @else {
                <app-settings-empty [message]="view().installed.emptyText() ?? ''" />
              }
            </app-settings-group>
          }
        } @else {
          <app-chat-import-boundary
            inline
            [source]="advanced"
            [inputs]="advancedInputs()"
            [fallback]="outline"
          />
        }
      </div>
    </app-settings-page>
    <ng-template #outline>
      <app-settings-group><app-settings-skeleton [rows]="4" /></app-settings-group>
    </ng-template>
  `,
  styles: `
    #plugin-settings-panel {
      display: grid;
      gap: var(--space-5);
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsInventory {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();

  protected readonly advanced = advancedSettings;
  protected readonly advancedInputs = computed(() => ({ page: this.page(), view: this.view() }));
  protected readonly hasInventory = computed(() => this.page().state.result !== null);
  /** Without a list, waiting for the connection or for a new answer comes first. */
  protected readonly error = computed(() => {
    const page = this.page();
    return this.hasInventory() || (page.gateway.connected && !page.loading)
      ? page.state.error
      : null;
  });
  protected readonly tabs = computed((): { value: PluginSettingsTab; label: string }[] => [
    { value: "installed", label: t("pluginsPage.settingsInstalled") },
    { value: "advanced", label: t("pluginsPage.advanced") },
  ]);
}
