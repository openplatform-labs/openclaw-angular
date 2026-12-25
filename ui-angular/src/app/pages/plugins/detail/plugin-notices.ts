import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { PluginRowMessageView } from "../parts/plugin-row-message";
import { pluginRowKey } from "../state/plugin-row-message";
import type { PluginsPageModel } from "../state/plugins-page-state";
import { PluginRetryError } from "./retry-error";

/** What failed or changed around an installed plugin, above its overview and its settings. */
@Component({
  selector: "app-plugin-notices",
  imports: [InlineAlert, PluginRetryError, PluginRowMessageView, SettingsGroup, SettingsSkeleton],
  template: `
    @if (state().error; as error) {
      <app-plugin-retry-error [error]="error" (retry)="page().refreshCatalog()" />
    }
    @if (inspectionError(); as error) {
      <app-plugin-retry-error [error]="error" (retry)="inspectAgain()" />
    } @else if (inspecting()) {
      <app-settings-group><app-settings-skeleton [rows]="2" /></app-settings-group>
    }
    @if (pluginError(); as error) {
      <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
    }
    @if (message(); as message) {
      <app-plugin-row-message [message]="message" />
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginNotices {
  readonly page = input.required<PluginsPageModel>();
  readonly pluginId = input.required<string>();

  protected readonly state = computed(() => this.page().read(), { equal: () => false });
  private readonly inspection = computed(() => this.page().inspectionRead.state());
  protected readonly inspectionError = computed(() => {
    const { error } = this.inspection();
    return error === null ? null : formatUiError(error);
  });
  /** Only while there is nothing else to show about the plugin. */
  protected readonly inspecting = computed(() => {
    const { detail } = this.state();
    return this.inspection().pending && !detail?.inspection && !detail?.catalog;
  });
  protected readonly pluginError = computed(() => {
    const error = this.state().result?.plugins.find(({ id }) => id === this.pluginId())?.error;
    return error ? formatUiExternalText(error) : null;
  });
  protected readonly message = computed(() => this.state().messages[pluginRowKey(this.pluginId())]);

  protected inspectAgain(): void {
    void this.page().showDetails(this.pluginId());
  }
}
