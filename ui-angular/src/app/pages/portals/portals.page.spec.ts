import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { PortalsPage } from "./portals.page";
import { openPortals, other, seeded } from "./testing/open-portals";

prepareJsdomForPopovers();
afterEach(() => vi.restoreAllMocks());

describe("the portals page", () => {
  it("reads the portal and the expanded view from the address", async () => {
    const page = openPortals(async () => ({ portals: [seeded, other] }), {
      component: PortalsPage,
      search: "?portal=p4000&view=expanded",
    });
    await page.expectFrame(other.title);
    expect(page.get(".portals-preview").hasAttribute("data-expanded")).toBe(true);

    page.location.set({ pathname: "/portals", search: "?portal=p3000", hash: "" });
    await page.expectFrame(seeded.title);
    expect(page.get(".portals-preview").hasAttribute("data-expanded")).toBe(false);
    expect(page.query(".hub-page-header")).not.toBeNull();
  });

  it("is ready at once and loads the list again when the outlet asks", async () => {
    const page = openPortals(async () => ({ portals: [seeded] }), { component: PortalsPage });
    expect(page.route()?.status()).toEqual({ kind: "ready" });
    await page.expectFrame(seeded.title);
    await page.route()?.reload?.();
    expect(page.calls("portal.list")).toHaveLength(2);
  });
});
