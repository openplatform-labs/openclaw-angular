import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { CatalogMenuState } from "../catalogs/catalog-menu-state";
import { menuRequest } from "../catalogs/testing/catalog-fixture";
import { createNoSidebarMenus } from "./sidebar-menus-port";

it("closes the catalog menu and fails for a session menu that nobody provides", () => {
  const catalogMenu = new CatalogMenuState();
  const menus = createNoSidebarMenus(catalogMenu);
  expect(menus.dismissTransientMenus()).toBe(false);
  catalogMenu.open(menuRequest, 1, 2);
  expect(menus.dismissTransientMenus()).toBe(true);
  expect(catalogMenu.isOpen()).toBe(false);
  catalogMenu.open(menuRequest, 1, 2);
  menus.disconnect();
  expect(catalogMenu.isOpen()).toBe(false);
  // SAFETY: the port fails before it reads the session.
  const session = {} as SidebarRecentSession;
  expect(() => menus.openSessionMenu(session, 0, 0, null)).toThrow("no session menu");
});
