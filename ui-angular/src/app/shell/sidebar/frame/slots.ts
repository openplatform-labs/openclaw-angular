import type { Type } from "@angular/core";

/**
 * The parts of the sidebar that other folders draw. Each is a component with the input `host`
 * (SidebarHost) unless its comment says otherwise, and loads when it is first on screen.
 */
export type SidebarSlot = () => Promise<Type<unknown>>;

export const loadPortalPin: SidebarSlot = async () =>
  (await import("../views/portal-pin-link")).PortalPinLink;
export const loadPagesMenu: SidebarSlot = async () =>
  (await import("../menus/sidebar-pages-menu")).SidebarPagesMenu;
export const loadAutomations: SidebarSlot = async () =>
  (await import("../views/sidebar-automations")).SidebarAutomations;
export const loadPortals: SidebarSlot = async () =>
  (await import("../views/sidebar-portals")).SidebarPortals;
export const loadCustomize: SidebarSlot = async () =>
  (await import("../views/sidebar-customize")).SidebarCustomize;
export const loadOnline: SidebarSlot = async () =>
  (await import("../views/app-sidebar-online")).AppSidebarOnline;
export const loadPluginSection: SidebarSlot = async () =>
  (await import("../menus/sidebar-pages-menu")).SidebarPluginSection;
export const loadAgentRoster: SidebarSlot = async () =>
  (await import("../views/sidebar-agent-roster")).SidebarAgentRoster;
export const loadSessionList: SidebarSlot = async () =>
  (await import("../sessions/session-list")).SessionList;
export const loadSessionToolbar: SidebarSlot = async () =>
  (await import("../sessions/session-list-toolbar")).SessionListToolbar;
/** The card of a newer build. Input `props`. */
export const loadUpdateCard: SidebarSlot = async () =>
  (await import("../../attention/sidebar-update-card")).SidebarUpdateCard;
export const loadCommunityInvite: SidebarSlot = async () =>
  (await import("../menus/sidebar-community-invite")).SidebarCommunityInvite;
/** Fills the identity menu too. Input `extension` beside `host`. */
export const loadOpenClawId: SidebarSlot = async () =>
  (await import("../../../features/openclaw-id/account/sidebar/openclaw-id-sidebar"))
    .OpenClawIdSidebar;
