import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { injectPlugins } from "../plugins-signal";

registerEnglishCatalog(registerPluginManagementEnglish);

export const CUSTOM_UI_DISABLED = "custom-plugin-ui-disabled";

/** Says that the gateway does not allow the interface of this plugin, and where to allow it. */
@Component({
  selector: "app-plugin-ui-disabled",
  imports: [TranslatePipe],
  template: `
    @if (disabled()) {
      <strong>{{ "pluginUi.customPluginsDisabled" | t }}</strong>
      <p>{{ "pluginUi.customPluginsEnableHint" | t }}</p>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    strong {
      display: block;
      color: var(--text-strong);
      font-weight: 600;
    }

    p {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: var(--control-ui-text-sm, 0.8125rem);
      line-height: 1.5;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginUiDisabled {
  readonly pluginId = input.required<string>();

  private readonly plugins = injectPlugins();
  protected readonly disabled = computed(() =>
    this.plugins()?.errors.some(
      ({ pluginId, code }) => pluginId === this.pluginId() && code === CUSTOM_UI_DISABLED,
    ),
  );
}
