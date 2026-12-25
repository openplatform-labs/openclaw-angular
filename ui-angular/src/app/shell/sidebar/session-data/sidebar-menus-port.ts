import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import type { CatalogMenuState } from "../catalogs/catalog-menu-state";

/**
 * What the session list needs from the menus of the sidebar. Their unit provides it; until then
 * `createNoSidebarMenus` states that none is mounted.
 */
export type SidebarMenusPort = {
  /** Set while a menu is open. The agent menu shows live counts, so the list keeps publishing. */
  readonly agentMenuPosition: { x: number; top: number } | null;
  readonly sessionSortMenuPosition: { x: number; y: number } | null;
  readonly sessionMenu: { readonly session: Pick<SidebarRecentSession, "key"> } | null;
  readonly catalogMenu: CatalogMenuState;
  openSessionMenu(
    session: SidebarRecentSession,
    x: number,
    y: number,
    trigger: HTMLElement | null,
  ): void;
  closeSessionMenu(): void;
  closeAgentMenu(): void;
  closePositionedMenu(menu: "sessionSort"): void;
  /** Closes what is open. Returns whether something was. */
  dismissTransientMenus(): boolean;
  connect(): void;
  disconnect(): void;
};

/** Only the catalog session menu has its state here. Opening a session menu fails. */
export function createNoSidebarMenus(catalogMenu: CatalogMenuState): SidebarMenusPort {
  return {
    agentMenuPosition: null,
    sessionSortMenuPosition: null,
    sessionMenu: null,
    catalogMenu,
    openSessionMenu() {
      throw new Error("The sidebar has no session menu. Pass `menus` to createSidebarSessions.");
    },
    closeSessionMenu() {},
    closeAgentMenu() {},
    closePositionedMenu() {},
    dismissTransientMenus() {
      const open = catalogMenu.isOpen();
      catalogMenu.close();
      return open;
    },
    connect() {},
    disconnect: () => catalogMenu.close(),
  };
}
