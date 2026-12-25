/**
 * The navigation around the pages. The shell loads AppSidebar on demand, so import
 * `./app-sidebar` itself there. Everything else is for the parts inside the sidebar, and for pages
 * that draw a piece of the header of the shell.
 */
export { AppTopbar } from "./app-topbar";
export { GatewayIdentityPlaceholder, GatewaySidebarSkeleton } from "./gateway-skeleton";
export { GatewayStatus } from "./gateway-status";
export { GatewayWordmarkText } from "./gateway-wordmark";
export { MobileHeaderNotice, type MobileHeaderNoticeContent } from "./mobile-header-notice";
export { MobileNavToggle } from "./mobile-nav-toggle";
export { provideNativeLinkMenu } from "./native-link-menu";
export {
  ContextNewSessionAction,
  NewSessionLink,
  type NewSessionRequest,
  SidebarNewSessionAction,
} from "./new-session-link";
export { ShellChromeControls, type CollapsedControls } from "./shell-chrome-controls";
export { SidebarAgentCard, SidebarIdentity } from "./sidebar-agent-card";
export { SIDEBAR_HOST, SIDEBAR_INPUTS, type SidebarHost } from "./sidebar-context";
export type * from "./sidebar-menus";
export { SidebarCollapseToggle } from "./sidebar-collapse-toggle";
export { SidebarNavLink } from "./sidebar-nav-link";
export {
  createSidebarNavigation,
  sidebarNavigationDestinations,
  type SidebarNavigation,
} from "./sidebar-navigation";
export { SidebarNavigationClick } from "./sidebar-navigation-click";
export { SidebarPanelFilter } from "./sidebar-panel-filter";
export { SidebarPanelHeader } from "./sidebar-panel-header";
export { SidebarPluginEntry } from "./sidebar-plugin-entry";
export { SidebarRouteEntry } from "./sidebar-route-entry";
export { SidebarViewBoundary, SidebarViewError, SidebarViewLoading } from "./sidebar-view-boundary";
export type { SidebarSlot } from "./slots";
export { SplashSidebar } from "./splash-sidebar";
