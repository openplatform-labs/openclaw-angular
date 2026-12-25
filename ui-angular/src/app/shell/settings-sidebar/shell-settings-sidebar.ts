import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { settingsNavigationLabelForRoute } from "@ui/lib/settings-navigation.ts";
import { createSaveIndicatorInput } from "../../pages/config/shell/save-indicator";
import { createSettingsSidebar } from "../../pages/config/shell/settings-sidebar-state";
import { ShellFrame } from "../frame/shell-frame";
import { createSettingsAgentChoice } from "./settings-agent-choice";
import { SettingsSidebar } from "./settings-sidebar";
import type { SettingsSidebarProps } from "./settings-sidebar-props";

const NO_LOCATION = { pathname: "", search: "", hash: "" };

/** Binds the navigation of the settings to the shell around it. LazySettingsSidebar loads it. */
@Component({
  selector: "app-shell-settings-sidebar",
  imports: [SettingsSidebar],
  template: `
    @let props = sidebarProps();
    <app-settings-sidebar
      [presentation]="props.presentation"
      [navigation]="navigation"
      [agents]="agents"
      [pageTitle]="pageTitle()"
      [connection]="connection()"
      [saveState]="saveState()"
      [footerStatus]="props.footerStatus ?? null"
      [basePath]="context.basePath"
      [gatewayVersion]="gatewayVersion()"
      (exit)="props.onExit()"
      (escape)="(props.onEscape ?? props.onExit)()"
      (about)="frame.shellNavigation.navigate('about')"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellSettingsSidebar {
  protected readonly frame = inject(ShellFrame);
  protected readonly context = this.frame.context;
  readonly sidebarProps = input.required<SettingsSidebarProps>();

  private readonly gateway = projectOwner(this.context.gateway, (owner) => owner.snapshot);
  private readonly config = projectOwner(this.context.config, (owner) => owner.current);

  protected readonly navigation = createSettingsSidebar(
    this.context,
    computed(() => {
      this.frame.shellRevision();
      const { activeRouteId, canAdmin, pluginTabs, activePluginTab } = this.sidebarProps();
      return {
        activeRouteId,
        canAdmin,
        pluginTabs: pluginTabs ?? [],
        activePluginTab: activePluginTab ?? null,
        location: this.frame.routeState.location ?? NO_LOCATION,
        query: this.frame.settingsSearchQuery,
      };
    }),
    {
      navigate: (routeId, options) => this.frame.shellNavigation.navigate(routeId, options),
      setQuery: (query) => (this.frame.settingsSearchQuery = query),
    },
  );
  protected readonly agents = createSettingsAgentChoice(this.context);
  protected readonly saveState = createSaveIndicatorInput(this.context);

  protected readonly pageTitle = computed(() => {
    i18nRevision();
    const { embeddedPluginTitle, activeRouteId, nativeDeviceSettings } = this.sidebarProps();
    return (
      embeddedPluginTitle ??
      settingsNavigationLabelForRoute(activeRouteId, nativeDeviceSettings?.snapshot)
    );
  });
  protected readonly connection = computed((): GatewayStatusProps | null => {
    const { connectionStatus } = this.sidebarProps();
    return (
      connectionStatus && {
        kind: connectionStatus,
        lastError: this.gateway.read().lastError,
        onRetry: this.frame.viewCallbacks.retryGateway,
        announce: true,
      }
    );
  });
  protected readonly gatewayVersion = computed(
    () => this.config.read().serverVersion || this.gateway.read().hello?.server?.version || null,
  );
}
