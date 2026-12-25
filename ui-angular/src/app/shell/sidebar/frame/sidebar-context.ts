import { InjectionToken, type Signal } from "@angular/core";
import type { SidebarInputs } from "../session-data/sidebar-properties";
import type { SidebarSessions } from "../session-data/sidebar-sessions";
import type { SidebarMenus } from "./sidebar-menus";
import type { SidebarNavigation } from "./sidebar-navigation";

/**
 * What AppSidebar hands to every part of the sidebar as `host`: the result of
 * createSidebarSessions() with the menus and the navigation. Read the owner with `select`; the
 * menus and the navigation track signals, so read them directly.
 */
export type SidebarHost = SidebarSessions & {
  readonly menus: SidebarMenus;
  /** The name under which the session list knows the menus. */
  readonly groupMenu: SidebarMenus;
  readonly navigation: SidebarNavigation;
};

/** The same object, for parts too deep for an input. Only below AppSidebar. */
export const SIDEBAR_HOST = new InjectionToken<SidebarHost>("The sidebar around this component");

/** Replaces the inputs from the shell frame, for the sidebar outside a shell. */
export const SIDEBAR_INPUTS = new InjectionToken<Signal<SidebarInputs>>("Inputs of the sidebar");
