import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PluginMutationAction } from "@ui/pages/plugins/plugins-page-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { Switch } from "../../../shared/ui/switch";
import { PluginAskAction } from "./plugin-ask-action";

registerEnglishCatalog(registerPluginManagementEnglish);

/**
 * What can be done with an installed plugin: connect its account, ask about it, uninstall it, turn
 * it on or off and open its settings. The owner runs the actions; nothing changes here before
 * `plugin` or `pending` does.
 */
@Component({
  selector: "app-plugin-lifecycle",
  imports: [Button, IconDirective, PluginAskAction, Spinner, Switch, Tooltip, TranslatePipe],
  templateUrl: "./plugin-lifecycle.html",
  styleUrl: "./plugin-lifecycle.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginLifecycle {
  readonly plugin = input.required<PluginCatalogItem>();
  /** The change that is running, `page.state.busy[pluginRowKey(plugin.id)]`. */
  readonly pending = input<PluginMutationAction>();
  /** `page.canMutate()` */
  readonly canMutate = input.required<boolean, unknown>({ transform: Boolean });
  /** `page.accessBlockedReason(result.mutationAllowed)` */
  readonly blockedReason = input<string | null>(null);
  readonly settingsHref = input.required<string>();
  /** Offers to ask about the plugin. */
  readonly canAsk = input(false, { transform: flag });
  /** The MCP server whose account is not connected yet. */
  readonly signInServer = input<string | null>();
  readonly signInBusy = input(false, { transform: flag });

  readonly enabledChange = output<boolean>();
  readonly uninstall = output();
  readonly openSettings = output();
  readonly ask = output();
  readonly signIn = output<string>();

  protected readonly settingsIcon = iconFor("settings");
  protected readonly reachable = { openOnClick: true };
  protected readonly silent = { openOnClick: true, describe: false };
  protected readonly busy = computed(() => this.pending() !== undefined);
  protected readonly toggling = computed(
    () => this.pending() === "enable" || this.pending() === "disable",
  );
  /** The old state until the change is done. */
  protected readonly checked = computed(() =>
    this.toggling() ? this.pending() === "disable" : this.plugin().enabled,
  );
  protected readonly toggleText = computed(() => {
    const pending = this.pending();
    return t(
      pending === "enable"
        ? "pluginsPage.enabling"
        : pending === "disable"
          ? "pluginsPage.disabling"
          : this.plugin().enabled
            ? "pluginsPage.enabled"
            : "pluginsPage.disabled",
    );
  });
  protected readonly toggleReason = computed(
    () =>
      this.blockedReason() ??
      (this.plugin().state === "needs-setup" ? t("pluginsPage.setupRequiredNotice") : null),
  );
  protected readonly canToggle = computed(
    () => this.canMutate() && this.plugin().state !== "needs-setup",
  );
  protected readonly leading = computed(
    () => Boolean(this.signInServer()) || this.canAsk() || Boolean(this.plugin().removable),
  );
  /** A plugin without its account does nothing, so connecting comes first. */
  protected readonly awaitingSignIn = computed(
    () => Boolean(this.signInServer()) && this.plugin().enabled,
  );

  protected remove(): void {
    if (this.canMutate() && !this.busy()) {
      this.uninstall.emit();
    }
  }

  protected readonly requestToggle = (): boolean => {
    if (this.canToggle() && !this.busy()) {
      this.enabledChange.emit(!this.plugin().enabled);
    }
    return false;
  };

  protected follow(event: MouseEvent): void {
    handleNavigationClick(event, () => this.openSettings.emit());
  }
}
