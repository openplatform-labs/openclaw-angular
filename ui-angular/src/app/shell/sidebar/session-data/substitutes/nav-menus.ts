import type { GatewayControlUiPluginTab } from "@ui/api/gateway.ts";
import {
  isPluginsHubRoute,
  isSessionsHubRoute,
  isSettingsNavigationRoute,
  type NavigationRouteId,
} from "@ui/app-navigation.ts";

/** Substitute for ui/src/components/app-sidebar-nav-menus.tsx, without its link view. */

const PLUGIN_TAB_GROUPS = ["chat", "control", "agent", "settings"] as const;

/** Whether a sidebar link stands for the open route. Hubs cover the routes below them. */
export function isSidebarRouteActive(
  activeRouteId: NavigationRouteId | undefined,
  routeId: NavigationRouteId,
): boolean {
  if (activeRouteId === undefined) {
    return false;
  }
  switch (routeId) {
    case "config":
      return isSettingsNavigationRoute(activeRouteId);
    case "plugins":
      return isPluginsHubRoute(activeRouteId);
    case "sessions":
      return isSessionsHubRoute(activeRouteId);
    default:
      return activeRouteId === routeId;
  }
}

/** Plugin tabs that belong in the sidebar, by group. Settings tabs show on the settings page. */
export function sidebarPluginTabs(
  tabs: readonly GatewayControlUiPluginTab[] | undefined,
): GatewayControlUiPluginTab[] {
  const listed = (tabs ?? []).filter((tab) => tab.placement !== "settings");
  return PLUGIN_TAB_GROUPS.flatMap((group) =>
    listed.filter((tab) => (tab.group ?? "control") === group),
  );
}
