import type { NavigationRouteId } from "@ui/app-navigation.ts";
import type {
  ControlUiContributions,
  ControlUiRegistration,
} from "@ui/plugins/control-ui-capability.ts";
import type { SidebarSessionMenus } from "../../../shared/session-actions/sidebar/sidebar-session-menus";
import type { SidebarMenusPort } from "../session-data/sidebar-menus-port";
import type { SidebarOwner } from "../session-data/sidebar-owner";

/** A page that a plugin adds to the navigation. */
export type PluginNavigation = ControlUiRegistration<ControlUiContributions["navigation"]>;

export type SidebarMenuPosition = { readonly x: number; readonly y: number };
export type SidebarFilterMenu = "peopleFilter" | "sessionSort" | "automationsFilter";
export type SidebarPositionedMenu =
  SidebarFilterMenu | "railPin" | "pluginNavigation" | "catalogView" | "identity";

/**
 * The menus of the sidebar as its other parts use them, with the names of
 * ui/src/components/sidebar-menus.tsx. The positions are getters that track signals: null while
 * the menu is closed. Read them in a template or a computed, not inside `select`.
 *
 * The unit of the menus implements it. AppSidebar creates one and calls bind() with its owner.
 */
export type SidebarMenus = Omit<SidebarMenusPort, "closePositionedMenu" | "closeAgentMenu"> &
  Pick<SidebarSessionMenus, "group" | "openSessionGroupMenu" | "closeSessionGroupMenu"> & {
    bind(owner: SidebarOwner): void;

    readonly peopleFilterMenuPosition: SidebarMenuPosition | null;
    readonly automationsFilterMenuPosition: SidebarMenuPosition | null;
    readonly catalogViewMenuPosition: (SidebarMenuPosition & { readonly catalogId: string }) | null;
    readonly railPinMenuPosition: object | null;
    readonly identityMenuPosition: object | null;

    /** The pins on the rail by their entry, for the menu that moves them and keeps the focus. */
    readonly railPins: Map<string, HTMLElement>;
    /** Set by the header of the workspace: where the focus goes when the agent menu has gone. */
    focusAgentRoster: (() => void) | undefined;

    isRouteEnabled(routeId: NavigationRouteId): boolean;
    openRailPinMenu(
      entry: string,
      label: string,
      x: number,
      y: number,
      trigger: HTMLElement | null,
    ): void;
    togglePositionedMenu(menu: SidebarFilterMenu, trigger: HTMLElement): void;
    closePositionedMenu(menu: SidebarPositionedMenu, options?: { restoreFocus?: boolean }): void;
    openPluginNavigationMenu(
      entry: PluginNavigation,
      x: number,
      y: number,
      trigger: HTMLElement,
    ): void;
    toggleCatalogViewMenu(catalogId: string, trigger: HTMLElement): void;
    openCatalogViewMenu(
      catalogId: string,
      x: number,
      y: number,
      trigger?: HTMLElement | null,
    ): void;

    toggleAgentMenu(trigger: HTMLElement): void;
    closeAgentMenu(options?: { restoreFocus?: boolean }): void;
    scheduleAgentMenuHoverOpen(trigger: HTMLElement, event: PointerEvent): void;
    handleAgentMenuTriggerPointerLeave(): void;
    toggleIdentityMenu(trigger: HTMLElement): void;
  };
