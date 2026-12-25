import type { SidebarHost } from "../frame/sidebar-context";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import type { SessionListHost } from "../sessions/session-list-host";
import type { CatalogViewHost } from "./catalog-view-model";

/** What the catalog groups read and call beside the session list. SidebarHost has all of it. */
export type CatalogGroupsHost = SessionListHost &
  Pick<SidebarHost, "catalogMenu"> & {
    readonly owner: CatalogViewHost & {
      readonly sessionData: Pick<SidebarOwner["sessionData"], "loadMoreSessionCatalog">;
      readonly sidebarMenus: Pick<SidebarOwner["sidebarMenus"], "closeSessionMenu">;
    };
    readonly menus: Pick<
      SidebarHost["menus"],
      "catalogViewMenuPosition" | "openCatalogViewMenu" | "toggleCatalogViewMenu"
    >;
  };
