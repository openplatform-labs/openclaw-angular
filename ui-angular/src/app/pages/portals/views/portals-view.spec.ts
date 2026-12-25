import type { PortalSummary } from "@openclaw/gateway-protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RequestHandler } from "../../../core/adapters/testing/gateway-fixture";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  access,
  openPortals,
  other,
  seeded,
  type OpenPortalsOptions,
} from "../testing/open-portals";

prepareJsdomForPopovers();
afterEach(() => vi.restoreAllMocks());

type Page = ReturnType<typeof openPortals>;
const list =
  (...portals: PortalSummary[]): RequestHandler =>
  async (method) =>
    method === "portal.list" ? { portals } : { ok: true };
const openList = async (portals: PortalSummary[], options: OpenPortalsOptions = {}) => {
  const page = openPortals(list(...portals), options);
  await page.expectFrame((options.inputs?.routePortalId === other.id ? other : portals[0]!).title);
  return page;
};
const says = (page: Page, text: string) => page.settled(() => expect(page.text()).toContain(text));
const escape = () =>
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
const locked: PortalSummary = { ...seeded, tokenQuery: undefined, url: undefined };
const overHttp: PortalSummary = {
  ...seeded,
  url: "http://preview.example.test:43123/?openclaw_portal=synthetic",
  publicUrl: "http://preview.example.test:43123/",
};
const permanent: PortalSummary = { ...other, permanent: { name: "notes" } };
const expanded = { routePortalId: seeded.id, expanded: true };

describe("before there is a portal", () => {
  it("shows the loading, the failure and reads again", async () => {
    const first = Promise.withResolvers<never>();
    const answers: unknown[] = [first.promise];
    const page = openPortals(async () => answers.shift() ?? { portals: [seeded] });
    expect(page.text(page.get('[role="status"]'))).toContain("Loading portals");
    first.reject(new Error("Synthetic portal list unavailable"));
    await says(page, "Synthetic portal list unavailable");
    expect(page.all('[role="alert"]')).toHaveLength(1);
    page.press("Retry");
    expect(page.text()).toContain("Loading portals");
    expect(page.text()).not.toContain("Synthetic portal list unavailable");
    await page.expectFrame(seeded.title);
  });

  it("says how to ask for one", async () => {
    const page = openPortals(list(), { snapshot: access(["operator.read"]) });
    await says(page, "Ask the agent to start a portal:");
    expect(page.texts(".portals-empty__prompts > span")).toEqual([
      "Show me in a portal.",
      "Start the application in a portal.",
      "Make the server available in a portal.",
    ]);
    expect(page.calls("portal.list")).toHaveLength(1);
  });

  it("says that the gateway is too old, without a request", async () => {
    const page = openPortals(list(), { snapshot: access(["operator.write"], ["users.self"]) });
    await says(page, "This Gateway doesn’t support portals.");
    expect(page.text()).not.toContain("Show me in a portal.");
    expect(page.request).not.toHaveBeenCalled();
  });

  it("takes the portals away when the right to read them ends", async () => {
    const page = await openList([seeded]);
    page.publish(access(["operator.sessions.read"]));
    await says(page, "You need read access to view portals. Ask a Gateway admin for access.");
    expect(page.frame()).toBeNull();
    expect(page.query(".portals-rail")).toBeNull();
  });

  it("leads back to all portals from an address that names nothing", async () => {
    const page = openPortals(list(), { inputs: { routePortalId: "gone" } });
    await page.settled(() => expect(page.findButton("Show all portals")).not.toBeNull());
    expect(page.text()).not.toContain("Show me in a portal.");
    page.press("Show all portals");
    expect(page.replace).toHaveBeenCalledWith("portals", { search: "" });
  });
});

describe("the list and the preview", () => {
  it("gives the frame the address, a sandbox and no referrer", async () => {
    const page = await openList([seeded, other]);
    const frame = page.frame()!;
    expect(frame.getAttribute("src")).toBe(seeded.url);
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(frame.getAttribute("sandbox")).toBe(
      "allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts",
    );
    // What the reader sees and copies has no access token.
    expect(page.text(page.get(".portals-preview__url"))).not.toContain("secret-token");
    expect(page.get(".portals-preview__url").title).not.toContain("secret-token");
  });

  it("never gives the frame a script as its address", async () => {
    const page = openPortals(
      list({ ...seeded, url: "javascript:alert(1)", publicUrl: "https://preview.example.test/" }),
    );
    await page.settled(() => expect(page.query(".portals-preview")).not.toBeNull());
    await page.settled(() =>
      expect(page.frame()?.getAttribute("src") ?? "").not.toMatch(/^javascript:/u),
    );
    expect(page.get(".portals-preview__url").getAttribute("href")).not.toMatch(/^javascript:/u);
  });

  it("marks the shown portal and puts a chosen one in the address", async () => {
    const page = await openList([seeded, other]);
    const rows = page.all<HTMLButtonElement>(".portals-rail__item");
    expect(rows.map((row) => row.getAttribute("aria-current"))).toEqual(["true", null]);
    rows[1]!.click();
    await page.expectFrame(other.title);
    expect(rows.map((row) => row.getAttribute("aria-current"))).toEqual([null, "true"]);
    expect(page.replace).toHaveBeenCalledWith("portals", { search: "?portal=p4000" });
  });

  it("keeps the frame while the connection comes back", async () => {
    const page = await openList([seeded, other]);
    const frame = page.frame();
    const { hello } = page.source.gateway.snapshot;
    page.publish({ phase: "reconnecting", hello: null });
    expect(page.frame()).toBe(frame);
    expect(page.button(`Close ${seeded.title}`).disabled).toBe(true);
    page.publish({ phase: "connected", hello });
    await page.settled(() => expect(page.calls("portal.list")).toHaveLength(2));
    expect(page.frame()).toBe(frame);
  });

  it("needs write access to show a portal", async () => {
    const page = openPortals(list(locked), { snapshot: access(["operator.read"]) });
    await says(page, "You need write access to view this portal.");
    expect(page.frame()).toBeNull();
    expect(page.query(".portals-preview__url")).toBeNull();
    expect(page.probe).not.toHaveBeenCalled();
  });

  it("explains an unreachable portal, checks it again and still lets it be closed", async () => {
    const page = openPortals(list(seeded));
    page.probe.mockRejectedValue(new TypeError("Failed to fetch"));
    await says(page, "Portal isn’t reachable");
    expect(page.frame()).toBeNull();
    page.press(`Close ${seeded.title}`);
    await page.settled(() => expect(page.calls("portal.close")).toEqual([{ id: seeded.id }]));

    const again = Promise.withResolvers<Response>();
    page.probe.mockReset().mockReturnValue(again.promise);
    page.press("Retry");
    expect(page.text()).toContain("Loading portal");
    expect(page.text()).not.toContain("Portal isn’t reachable");
    again.resolve(new Response());
    await page.expectFrame(seeded.title);
  });

  it("asks before it closes a portal", async () => {
    const page = await openList([seeded, other]);
    page.confirm.mockResolvedValueOnce(false);
    page.press(`Close ${seeded.title}`);
    expect(page.confirm.mock.calls[0]?.[0]).toMatchObject({
      title: "Close Seeded app?",
      message: "Its link stops working immediately. The agent or an operator has to open it again.",
      confirmLabel: "Close portal",
      danger: true,
    });
    await page.settled(() => expect(page.calls("portal.close")).toEqual([]));
    expect(page.frame()).not.toBeNull();
    page.press(`Close ${seeded.title}`);
    await page.settled(() => expect(page.calls("portal.close")).toEqual([{ id: seeded.id }]));
  });

  it("says beside the portal why it could not be closed", async () => {
    const page = openPortals(async (method) => {
      if (method === "portal.close") throw new Error("First app still open");
      return { portals: [seeded] };
    });
    await page.expectFrame(seeded.title);
    page.press(`Close ${seeded.title}`);
    await says(page, "First app still open");
    expect(page.button(`Close ${seeded.title}`).disabled).toBe(false);
    expect(page.frame()).not.toBeNull();
  });

  it("pins and unpins", async () => {
    const page = await openList([seeded]);
    page.press("Pin");
    expect(page.settings().sidebarEntries).toEqual(["portal:p3000"]);
    page.press("Unpin");
    expect(page.settings().sidebarEntries).toEqual([]);
    expect(page.findButton("Pin")).not.toBeNull();
  });
});

describe("permanent portals", () => {
  it("lists a closed one and opens it again in its place", async () => {
    let open = true;
    const page = openPortals(
      async (method) => {
        if (method === "portal.close") open = false;
        if (method === "portal.open") open = true;
        const closedPermanent = [{ name: "notes", title: other.title, port: other.port }];
        return open ? { portals: [seeded, permanent] } : { portals: [seeded], closedPermanent };
      },
      { inputs: { routePortalId: "notes" } },
    );
    await page.expectFrame(other.title);
    expect(page.get(".portals-rail__permanent").title).toBe(
      "Kept open by Gateway config. If closed, it comes back when the Gateway restarts or when you reopen it.",
    );
    expect(page.all(".portals-rail__permanent")).toHaveLength(1);
    page.press("Close Other app until the Gateway restarts");
    await says(page, "Other app is closed");
    expect(page.confirm.mock.calls[0]?.[0].message).toContain("you can reopen it from Portals");
    expect(page.frame()).toBeNull();
    const closed = page.get(".portals-rail__item--closed");
    expect(closed.getAttribute("aria-current")).toBe("true");
    expect(closed.textContent).toContain("Closed");

    page.set("expanded", true);
    expect(page.query(".portals-rail")).toBeNull();
    expect(page.query(".portals-preview__header")).toBeNull();
    page.press("Reopen");
    await page.expectFrame(other.title);
    expect(page.calls("portal.open")).toEqual([{ port: other.port }]);
    expect(page.text()).not.toContain("Other app is closed");
  });

  it("says why it could not be opened again", async () => {
    const page = openPortals(
      async (method) => {
        if (method === "portal.open") throw new Error("Port 4000 is in use");
        return {
          portals: [],
          closedPermanent: [{ name: "notes", title: other.title, port: other.port }],
        };
      },
      { inputs: { routePortalId: "notes" } },
    );
    await says(page, "Other app is closed");
    page.press("Reopen");
    await says(page, "Port 4000 is in use");
    expect(page.button("Reopen").disabled).toBe(false);
  });

  it("puts a closed one in the header when the sidebar has the list", async () => {
    const page = openPortals(
      async () => ({
        portals: [seeded],
        closedPermanent: [{ name: "notes", title: other.title, port: other.port }],
      }),
      { inputs: { routePortalId: "notes" }, listed: true },
    );
    await says(page, "Other app is closed");
    expect(page.query(".portals-rail")).toBeNull();
    expect(page.texts(".hub-page-header--wide h1")).toEqual([other.title]);
    expect(page.texts(".hub-page-header--wide .page-subtitle")).toEqual(["Port 4000"]);
  });
});

describe("the expanded view", () => {
  it("fills the page and goes back by its button or Escape, with the same frame", async () => {
    const page = await openList([seeded, other], {
      inputs: { routePortalId: other.id, expanded: true },
    });
    const frame = page.frame();
    expect(page.get(".portals-preview").hasAttribute("data-expanded")).toBe(true);
    expect(page.query(".hub-page-header")).toBeNull();
    expect(page.query(".portals-rail")).toBeNull();
    expect(page.texts(".portals-preview__title")).toEqual([other.title]);
    page.press("Show all portals");
    expect(page.replace).toHaveBeenLastCalledWith("portals", { search: "?portal=p4000" });
    escape();
    expect(page.replace).toHaveBeenCalledTimes(2);

    page.set("expanded", false);
    expect(page.query(".portals-rail")).not.toBeNull();
    expect(page.query(".hub-page-header")).not.toBeNull();
    expect(page.frame()).toBe(frame);
    escape();
    expect(page.replace).toHaveBeenCalledTimes(2);
  });

  it("opens as a new entry of the history", async () => {
    const page = await openList([seeded]);
    page.press(`Expand ${seeded.title}`);
    expect(page.navigate).toHaveBeenCalledWith("portals", {
      search: "?portal=p3000&view=expanded",
    });
  });

  it("shows only the app of a pinned portal, with nothing that closes it", async () => {
    const page = await openList([seeded, other], {
      inputs: { routePortalId: other.id, expanded: true },
      sidebarEntries: ["portal:p4000"],
    });
    const frame = page.frame();
    expect(page.query(".portals-preview__header")).toBeNull();
    expect(page.all(".portals-preview :is(button, cds-button, a[href], [tabindex])")).toEqual([]);
    escape();
    expect(page.replace).not.toHaveBeenCalled();

    page.settings.set({ sidebarEntries: [] });
    await page.settled(() => expect(page.findButton("Pin")).not.toBeNull());
    expect(page.query(".portals-preview__close")).toBeNull();
    expect(page.query(".portals-preview__url")).toBeNull();
    page.press("Pin");
    expect(page.query(".portals-preview__header")).toBeNull();
    expect(page.frame()).toBe(frame);
  });

  it("lets a person leave it who may only read", async () => {
    const page = openPortals(list(locked), { inputs: expanded });
    await says(page, "Write access required");
    page.press("Show all portals");
    expect(page.replace).toHaveBeenCalledWith("portals", { search: "?portal=p3000" });
  });

  it.each([
    ["needs a new tab", overHttp, false, "Open this HTTP portal in a new tab"],
    ["is unreachable", seeded, true, "Portal isn’t reachable"],
    ["needs write access", locked, false, "Write access required"],
  ] as const)(
    "keeps the message when a pinned portal %s",
    async (_name, target, fails, message) => {
      const page = openPortals(list(target), {
        inputs: expanded,
        sidebarEntries: ["portal:p3000"],
      });
      if (fails) page.probe.mockRejectedValue(new TypeError("Failed to fetch"));
      await says(page, message);
      expect(page.query(".portals-preview__header")).toBeNull();
      expect(page.frame()).toBeNull();
    },
  );
});

describe("in the side panel", () => {
  const embedded = { embedded: true, requestedPortalId: seeded.id };

  it("reloads the app in a new frame", async () => {
    const page = await openList([seeded], { inputs: embedded });
    const original = page.frame();
    expect(page.texts(".portals-embedded__name")).toEqual([seeded.title]);
    expect(page.texts(".portals-embedded__origin")).toEqual(["https://preview.example.test:8443"]);
    const again = Promise.withResolvers<Response>();
    page.probe.mockReturnValueOnce(again.promise);
    page.press("Refresh");
    expect(page.frame()).toBeNull();
    expect(page.button("Refresh").disabled).toBe(true);
    again.resolve(new Response());
    await page.expectFrame(seeded.title);
    expect(page.frame()).not.toBe(original);
    expect(page.frame()?.getAttribute("src")).toBe(seeded.url);
  });

  it("copies the link without its token", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), { clipboard: { writeText } }),
    );
    const page = await openList([seeded], { inputs: embedded });
    await page.openMenu();
    await page.choose("Copy link");
    expect(writeText).toHaveBeenCalledExactlyOnceWith(seeded.publicUrl);
    expect(page.toast).toHaveBeenCalledWith(expect.objectContaining({ severity: "success" }));
  });

  it("opens the portals page expanded", async () => {
    const page = await openList([seeded], { inputs: embedded });
    await page.openMenu();
    await page.choose(`Expand ${seeded.title}`);
    expect(page.navigate).toHaveBeenCalledWith("portals", {
      search: "?portal=p3000&view=expanded",
    });
  });

  it("offers on a phone only the browser and closing, and the latter with write access", async () => {
    const page = await openList([seeded], { inputs: { ...embedded, mobile: true } });
    expect(page.findButton("Refresh")).toBeNull();
    page.publish(access(["operator.read"]));
    await page.openMenu();
    expect(page.item("Copy link")).toBeNull();
    expect(page.item("Open in browser")?.getAttribute("href")).toBe(seeded.url);
    const close = page.item("Close portal")!;
    expect(close.getAttribute("aria-disabled")).toBe("true");
    close.click();
    expect(page.confirm).not.toHaveBeenCalled();
    page.publish(access(["operator.write"]));
    await page.choose("Close portal");
    expect(page.confirm).toHaveBeenCalledOnce();
    await page.settled(() => expect(page.calls("portal.close")).toEqual([{ id: seeded.id }]));
  });

  it("keeps the frame while the panel is hidden and answers the command that shows it", async () => {
    let title: string = seeded.title;
    const page = openPortals(
      async (method) => (method === "portal.list" ? { portals: [{ ...seeded, title }] } : {}),
      { inputs: embedded },
    );
    await page.expectFrame(title);
    const frame = page.frame();
    page.set("presented", false);
    expect(page.frame()).toBe(frame);
    title = "Refreshed app";
    page.toggle({ portalId: seeded.id, requestId: "show-again" });
    page.set("presented", true);
    await page.expectFrame(title);
    expect(page.frame()).toBe(frame);
    expect(page.probe).toHaveBeenCalledOnce();
    expect(page.calls("ui.command.result")).toEqual([
      {
        requestId: "show-again",
        presentation: { portalId: seeded.id, status: "unverified", reason: "network-reachable" },
      },
    ]);
  });

  it("explains what a portal over HTTP needs", async () => {
    const page = openPortals(list(overHttp), { inputs: embedded });
    await page.settled(() => expect(page.findButton("Retry")).not.toBeNull());
    expect(page.frame()).toBeNull();
    const link = page
      .all<HTMLElement & { href: string }>("cds-button")
      .find((entry) => entry.href)!;
    expect(link.href).toBe(overHttp.url);
    expect(link).toHaveProperty("linkRole", "link");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("has no list and nothing to ask for when nothing is open", async () => {
    const page = openPortals(list(), { inputs: { embedded: true } });
    await page.settled(() => expect(page.query("app-panel-empty-state")).not.toBeNull());
    expect(page.query(".hub-page-header")).toBeNull();
    expect(page.text()).not.toContain("Show me in a portal.");
  });
});

describe("a device that is starting", () => {
  it("names each state and shows an app only once it was opened", async () => {
    let status = "starting";
    const page = openPortals(
      async (method, params) =>
        method === "portal.list"
          ? { portals: [seeded] }
          : { ...(params as { environmentId: string }), id: "machine", type: "worker", status },
      { inputs: { embedded: true, requestedEnvironmentId: "machine" } },
    );
    await says(page, "Starting your device");
    expect(page.calls("portal.list")).toEqual([]);
    status = "available";
    page.set("presented", false);
    page.set("presented", true);
    await says(page, "Waiting for your app");
    expect(page.frame()).toBeNull();
    page.toggle({ portalId: seeded.id });
    await page.expectFrame(seeded.title);
  });

  it.each([
    ["unavailable", "This device is unavailable."],
    ["error", "This device is unavailable."],
    ["stopping", "This device is stopping."],
  ])("checks a device again that is %s", async (status, message) => {
    const page = openPortals(async () => ({ id: "machine", type: "worker", status }), {
      inputs: { embedded: true, requestedEnvironmentId: "machine" },
    });
    await says(page, message);
    page.press("Check again");
    await page.settled(() => expect(page.calls("environments.status")).toHaveLength(2));
  });

  it("says that the status could not be read, and reads again", async () => {
    const answers: unknown[] = [Promise.reject(new Error("Synthetic environment unavailable"))];
    const page = openPortals(
      async () => answers.shift() ?? { id: "machine", type: "worker", status: "available" },
      { inputs: { embedded: true, requestedEnvironmentId: "machine" } },
    );
    await says(page, "Couldn’t check this device’s status.");
    expect(page.text()).toContain("Synthetic environment unavailable");
    page.press("Check again");
    await says(page, "Waiting for your app");
  });
});
