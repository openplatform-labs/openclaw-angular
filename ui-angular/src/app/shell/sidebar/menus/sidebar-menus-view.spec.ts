import { afterEach, describe, expect, it, vi } from "vitest";
import { SidebarMenusView } from "./sidebar-menus-view";
import { startMenus } from "./testing/menus-fixture";

afterEach(() => vi.restoreAllMocks());

describe("the menus of the sidebar on demand", () => {
  it("opens a menu as soon as its code is there", async () => {
    const { menus, trigger, find, get, settle } = await startMenus({ view: SidebarMenusView });
    menus.toggleIdentityMenu(trigger);
    await vi.waitFor(async () => {
      await settle();
      expect(find(".sidebar-identity-menu")).not.toBeNull();
    });
    expect(get(".sidebar-identity-menu").matches(":popover-open")).toBe(true);
  });

  it("asks for the code again at the next opening after a failure", async () => {
    const { menus, trigger, settle, find } = await startMenus({ view: SidebarMenusView });
    menus.toggleIdentityMenu(trigger);
    menus.viewFailed();
    await settle();
    expect(menus.needsView).toBe(false);
    expect(find(".sidebar-identity-menu")).toBeNull();
    menus.toggleIdentityMenu(trigger);
    await vi.waitFor(async () => {
      await settle();
      expect(find(".sidebar-identity-menu")).not.toBeNull();
    });
  });
});
