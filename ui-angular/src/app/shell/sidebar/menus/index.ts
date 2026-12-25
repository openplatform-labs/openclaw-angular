/**
 * The menus of the sidebar.
 *
 * AppSidebar creates them with `createSidebarMenus()`, gives them to createSidebarSessions() as
 * `menus` and binds the owner; SidebarMenusView shows them and loads their code on demand. The
 * views named by type here load with a dynamic import of their own file.
 */
export {
  createSidebarMenus,
  menusController,
  SidebarMenusController,
  type AgentMenuPosition,
  type CatalogViewMenuPosition,
  type IdentityMenuPosition,
  type PluginNavigationMenuPosition,
  type RailPinMenuPosition,
} from "./sidebar-menus";
export { SidebarMenusView } from "./sidebar-menus-view";
export type { IdentityMenuExtension } from "./sidebar-identity-menu";
export type { SidebarCommunityInvite } from "./sidebar-community-invite";
export type { SidebarPagesMenu, SidebarPluginSection } from "./sidebar-pages-menu";
export type { ThemeModeToggle } from "./theme-mode-toggle";
