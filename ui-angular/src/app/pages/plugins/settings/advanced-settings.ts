import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ConfigNode } from "../../../shared/config-form/config-node";
import { PluginManager } from "../../../shared/plugin-host/manager/plugin-manager";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { PluginRetryError } from "../detail/retry-error";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";

registerEnglishCatalog(registerPluginManagementEnglish);
registerEnglishCatalog(registerSettingsEnglish);

/** The settings of all plugins together: which may load, from where, and what fills a slot. */
@Component({
  selector: "app-plugin-advanced-settings",
  imports: [
    ConfigNode,
    PluginManager,
    PluginRetryError,
    RefreshButton,
    SettingsEmpty,
    SettingsSection,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <openclaw-plugin-manager [inventory]="inventory()" />
    <app-settings-section
      [heading]="'pluginsPage.advanced' | t"
      [description]="'pluginsPage.advancedDescription' | t"
    >
      <app-refresh-button
        data-section-action
        [label]="'common.reload' | t"
        [busy]="reading()"
        (refresh)="page().reloadConfig()"
      />
      @if (!view().canReadSettings()) {
        <app-settings-empty [message]="'configView.readRestricted' | t" />
      } @else if (!connected() && !view().advanced()) {
        <app-settings-empty live [message]="'pluginsPage.connectToManage' | t" />
      } @else {
        @if (view().advanced(); as params) {
          <app-config-node [params]="params" />
        } @else if (schemaMissing()) {
          <app-settings-empty [message]="'pluginsPage.schemaUnavailable' | t" />
        }
        @if (view().advancedError(); as error) {
          <app-plugin-retry-error [error]="error.text" (retry)="view().retryConfig(error.cause)" />
        } @else if (loading()) {
          <app-settings-skeleton [rows]="4" />
        }
      }
    </app-settings-section>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-8);
      min-width: 0;
    }
  `,
  host: { id: "plugin-settings-advanced", class: "settings-stack" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginAdvancedSettings {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();

  /** The configuration changes in place, together with the state of the page. */
  private readonly config = computed(
    () => {
      this.page().read();
      return this.page().context.runtimeConfig.state;
    },
    { equal: () => false },
  );
  protected readonly inventory = computed(() => this.page().state.result?.plugins);
  protected readonly connected = computed(() => {
    this.page().read();
    return this.page().gateway.connected;
  });
  protected readonly reading = computed(
    () => this.config().configLoading || this.config().configSchemaLoading,
  );
  protected readonly loading = computed(
    () =>
      !this.view().advanced() && (this.config().configSchemaLoading || !this.config().configForm),
  );
  protected readonly schemaMissing = computed(
    () => !this.view().advancedError() && !this.loading() && Boolean(this.config().configForm),
  );
}
