import { signal, type EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { EnvironmentSummary, PortalSummary } from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  mockDocumentVisibility,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { SettingsService } from "../../../core/settings/settings.service";
import { ToastService } from "../../../core/toasts/toast.service";
import { portalSubtitle } from "./portal-presentation";
import { createPortals, type PortalsPresentation } from "./portals-model";
import { PortalsSectionMemory } from "./portals-section-memory.service";
import { PortalsSidebarSource } from "./portals-sidebar-source.service";

const portal = {
  id: "p3000",
  title: "Seeded app",
  port: 3000,
  listenPort: 43_123,
  tokenQuery: "openclaw_portal=secret-token",
  url: "https://preview.example.test:8443/app?view=one&openclaw_portal=secret-token#section",
  publicUrl: "https://preview.example.test:8443/app?view=one#section",
  description: "Use the seeded test account.",
  createdAtMs: 1_000,
} satisfies PortalSummary;
const other = { ...portal, id: "p4000", title: "Other app", port: 4000 };
const machine = (id: string, status: EnvironmentSummary["status"]): EnvironmentSummary => ({
  id,
  type: "worker",
  status,
});

const fetchPortal = vi.fn<() => Promise<Response>>();
let page: EnvironmentInjector | undefined;

type SetupOptions = {
  presentation?: Partial<PortalsPresentation>;
  snapshot?: Partial<ApplicationGatewaySnapshot>;
  sidebarEntries?: string[];
  remembered?: string;
};

function setup(handler: RequestHandler, options: SetupOptions = {}) {
  const request = vi.fn(handler);
  const source = createGatewayFixture({ client: gatewayClient(request), hello: null });
  source.mutate({
    hello: gatewayHello(
      ["portal.list", "portal.close", "portal.open", "environments.status", "ui.command.result"],
      ["operator.write"],
    ),
    ...options.snapshot,
  });
  const events = new Set<(event: { event: string }) => void>();
  Object.assign(source.gateway, {
    connection: { gatewayUrl: "wss://gateway.example.test:18789/control" },
    subscribeEvents: (listener: (event: { event: string }) => void) => {
      events.add(listener);
      return () => events.delete(listener);
    },
  });
  const settings = signal({ sidebarEntries: options.sidebarEntries ?? [] });
  const confirm = vi.fn<(options: { title: string; message: string }) => Promise<boolean>>(
    async () => true,
  );
  const navigate = vi.fn(async () => true);
  const replace = vi.fn(async () => true);
  const toast = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      { provide: DialogService, useValue: { confirm } },
      { provide: ToastService, useValue: { show: toast } },
      { provide: NavigationService, useValue: { navigate, replace } },
      {
        provide: SettingsService,
        useValue: {
          settings,
          patch: (patch: { sidebarEntries: string[] }) => settings.set(patch),
        },
      },
    ],
  });
  if (options.remembered) {
    TestBed.inject(PortalsSectionMemory).remember(options.remembered);
  }
  const presentation = signal<PortalsPresentation>({
    embedded: false,
    presented: true,
    requestedPortalId: null,
    requestedEnvironmentId: null,
    routePortalId: null,
    expanded: false,
    ...options.presentation,
  });
  page = createPageInjector();
  const model = createPortals(presentation, { injector: page });
  TestBed.tick();
  return {
    model,
    source,
    request,
    confirm,
    navigate,
    replace,
    toast,
    settings,
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    emitChanged: () => events.forEach((listener) => listener({ event: "portal.changed" })),
    present(patch: Partial<PortalsPresentation>) {
      presentation.update((value) => ({ ...value, ...patch }));
      TestBed.tick();
    },
  };
}

type View = ReturnType<typeof setup>;
const listing =
  (...portals: PortalSummary[]): RequestHandler =>
  async (method) =>
    method === "portal.list" ? { portals } : { ok: true };
const framed = (view: View, id: string) =>
  vi.waitFor(() => {
    expect(view.model.preview()?.portal.id).toBe(id);
    expect(view.model.preview()?.frameKey).not.toBeNull();
  });
const flushAsync = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  fetchPortal.mockReset().mockResolvedValue(new Response());
  vi.stubGlobal("fetch", fetchPortal);
});
afterEach(() => {
  page?.destroy();
  page = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("portal list", () => {
  it("retries a failed first read", async () => {
    const view = setup(listing(portal));
    const { model, request } = view;
    await framed(view, portal.id);
    page?.destroy();
    TestBed.resetTestingModule();

    let reads = 0;
    const failing = setup(async () => {
      if (++reads === 1) {
        throw new Error("Synthetic list unavailable");
      }
      return { portals: [portal] };
    });
    expect(failing.model.phase()).toBe("loading");
    await vi.waitFor(() => expect(failing.model.phase()).toBe("failed"));
    expect(failing.model.error()).toContain("Synthetic list unavailable");
    const retry = failing.model.loadPresentation();
    expect(failing.model.phase()).toBe("loading");
    await retry;
    await framed(failing, portal.id);
    expect(failing.model.phase()).toBe("portal");
    expect(request).toHaveBeenCalledOnce();
    expect(model.connected()).toBe(false);
  });

  it("explains an empty page", async () => {
    const offline = setup(listing(), { snapshot: { phase: "reconnecting", hello: null } });
    expect(offline.model.phase()).toBe("empty");
    expect(offline.model.emptyReason()).toBe("loading");
    expect(offline.request).not.toHaveBeenCalled();
    offline.source.publish({ phase: "connected", hello: gatewayHello([], ["operator.read"]) });
    expect(offline.model.emptyReason()).toBe("unsupported");
    expect(offline.request).not.toHaveBeenCalled();
    offline.source.publish({ phase: "reconnecting" });
    offline.source.publish({
      phase: "connected",
      hello: gatewayHello(["portal.list"], ["operator.read"]),
    });
    await vi.waitFor(() => expect(offline.model.emptyReason()).toBe("none"));
    offline.present({ routePortalId: "gone" });
    expect(offline.model.emptyReason()).toBe("unavailable");
  });

  it("keeps the selection and its frame through a reconnect, not for another account", async () => {
    let title = "Selected app";
    const view = setup(async () => ({ portals: [portal, { ...other, title }] }), {
      snapshot: { selfUser: { id: "first", name: "First" } },
    });
    const { model, source } = view;
    await framed(view, portal.id);
    model.selectPortal(other);
    expect(view.replace).toHaveBeenLastCalledWith("portals", { search: "?portal=p4000" });
    await framed(view, other.id);
    const frame = model.preview()?.frameKey;
    source.publish({ phase: "reconnecting" });
    expect(model.preview()).toMatchObject({ frameKey: frame, closeDisabled: true });
    title = "Refreshed selection";
    source.publish({ phase: "connected" });
    await vi.waitFor(() => expect(model.preview()?.portal.title).toBe(title));
    expect(model.preview()?.frameKey).toBe(frame);
    source.publish({ selfUser: { id: "second", name: "Second" } });
    expect(model.selectedPortal()).toBeNull();
    await framed(view, portal.id);
    expect(model.preview()?.frameKey).not.toBe(frame);
  });

  it("clears portals when read access is lost and ignores events", async () => {
    const view = setup(listing(portal));
    await framed(view, portal.id);
    view.source.publish({ hello: gatewayHello(["portal.list"], ["operator.sessions.read"]) });
    view.emitChanged();
    expect(view.model.emptyReason()).toBe("read-denied");
    expect(view.model.portals()).toEqual([]);
    expect(view.calls("portal.list")).toHaveLength(1);
  });

  it("returns to the remembered portal once and remembers the shown one", async () => {
    const view = setup(listing(portal, other), { remembered: "?portal=p4000" });
    await framed(view, other.id);
    expect(view.replace).toHaveBeenCalledExactlyOnceWith("portals", { search: "?portal=p4000" });
    view.present({ routePortalId: portal.id });
    await framed(view, portal.id);
    expect(TestBed.inject(PortalsSectionMemory).search()).toBe("?portal=p3000");
    view.source.publish({ selfUser: { id: "a", name: "A" } });
    view.source.publish({ selfUser: { id: "b", name: "B" } });
    expect(TestBed.inject(PortalsSectionMemory).search()).toBeNull();
  });

  it("tells generated ids from permanent names", async () => {
    const named = { ...other, permanent: { name: portal.id } };
    const view = setup(listing(named, portal), { presentation: { routePortalId: portal.id } });
    await framed(view, portal.id);
    view.present({ routePortalId: ".p3000" });
    await framed(view, named.id);
    view.model.togglePin(named);
    expect(view.settings().sidebarEntries).toEqual(["portal:.p3000"]);
    expect(view.model.preview()?.pinned).toBe(true);
    view.model.togglePin(named);
    expect(view.settings().sidebarEntries).toEqual([]);
    view.present({ routePortalId: "gone" });
    expect(view.model.preview()).toBeNull();
    view.model.showAll();
    expect(view.replace).toHaveBeenLastCalledWith("portals", { search: "" });
  });

  it("registers for the sidebar without dropping a newer page", () => {
    const { model } = setup(listing());
    const sidebar = TestBed.inject(PortalsSidebarSource);
    const release = sidebar.register(model);
    const newer = { ...model };
    sidebar.register(newer);
    release();
    expect(sidebar.model()).toBe(newer);
    expect(portalSubtitle(portal)).toBe("Port 3000 · Use the seeded test account.");
  });
});

describe("preview", () => {
  it("needs write access to launch a portal", async () => {
    const view = setup(listing({ ...portal, tokenQuery: undefined, url: undefined }));
    await vi.waitFor(() => expect(view.model.preview()?.canLaunch).toBe(false));
    expect(view.model.preview()?.frameKey).toBeNull();
    expect(fetchPortal).not.toHaveBeenCalled();
  });

  it("checks an unreachable portal again and gives a refreshed one a new frame", async () => {
    fetchPortal.mockRejectedValueOnce(new TypeError("offline"));
    const view = setup(listing(portal));
    const { model } = view;
    await vi.waitFor(() => expect(model.preview()?.notice).toBe("unreachable"));
    expect(model.preview()?.frameKey).toBeNull();
    model.refreshPortal(portal);
    expect(model.preview()?.status).toBe("probing");
    await framed(view, portal.id);
    const frame = model.preview()?.frameKey;
    expect(model.preview()?.displayUrl).toBe("https://preview.example.test:8443/app#section");
    model.refreshPortal(portal);
    expect(model.preview()?.frameKey).toBeNull();
    await framed(view, portal.id);
    expect(model.preview()?.frameKey).not.toBe(frame);
  });

  it("drops a late check from the previous connection", async () => {
    const late = Promise.withResolvers<Response>();
    fetchPortal.mockReturnValueOnce(late.promise).mockRejectedValueOnce(new TypeError("offline"));
    const view = setup(listing(portal));
    await vi.waitFor(() => expect(fetchPortal).toHaveBeenCalledOnce());
    view.source.publish({ client: gatewayClient(listing(portal)) });
    await vi.waitFor(() => expect(view.model.preview()?.notice).toBe("unreachable"));
    late.resolve(new Response());
    await flushAsync();
    expect(view.model.preview()?.notice).toBe("unreachable");
  });

  it.each([
    ["http://127.0.0.1:43123/", true, "blocked", "remote-ingress-required"],
    ["http://preview.example.test:43123/", true, "new-tab-required", "new-tab-required"],
    ["https://preview.example.test/", false, "blocked", "network-unreachable"],
    ["https://preview.example.test/", true, "unverified", "network-reachable"],
  ] as const)("answers a command about %s (reachable: %s)", async (url, reachable, ...outcome) => {
    if (!reachable) {
      fetchPortal.mockRejectedValue(new TypeError("offline"));
    }
    const view = setup(
      listing({ ...portal, publicUrl: url, url: `${url}?openclaw_portal=synthetic` }),
      { presentation: { embedded: true, requestedPortalId: portal.id } },
    );
    view.model.handleToggle({ open: true, portalId: portal.id, requestId: "one" });
    const [status, reason] = outcome;
    await vi.waitFor(() =>
      expect(view.calls("ui.command.result")).toEqual([
        { requestId: "one", presentation: { portalId: portal.id, status, reason } },
      ]),
    );
  });

  it.each([
    ["https://preview.example.test:8443/app", "unverified", "probe-blocked"],
    ["https://elsewhere.example.test/", "blocked", "network-unreachable"],
  ])("tells a check that the page's own policy blocked at %s", async (blockedURI, ...outcome) => {
    fetchPortal.mockImplementation(async () => {
      document.dispatchEvent(Object.assign(new Event("securitypolicyviolation"), { blockedURI }));
      throw new TypeError("Failed to fetch");
    });
    const view = setup(listing(portal), {
      presentation: { embedded: true, requestedPortalId: portal.id },
    });
    view.model.handleToggle({ open: true, portalId: portal.id, requestId: "one" });
    const [status, reason] = outcome;
    await vi.waitFor(() =>
      expect(view.calls("ui.command.result")).toEqual([
        { requestId: "one", presentation: { portalId: portal.id, status, reason } },
      ]),
    );
    const shown = reason === "probe-blocked";
    expect(view.model.preview()?.frameKey !== null).toBe(shown);
    expect(view.model.preview()?.notice).toBe(shown ? null : "unreachable");
  });

  it.each([
    ["success", "Link copied", () => Promise.resolve()],
    ["error", "Couldn’t copy the link. Try again.", () => Promise.reject(new Error("denied"))],
  ])("copies the link without its token (%s)", async (severity, message, write) => {
    const writeText = vi.fn(write);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const view = setup(listing(portal));
    await view.model.copyLink(portal);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(portal.publicUrl);
    expect(view.toast.mock.calls).toEqual([[{ severity, message }]]);
  });

  it("keeps the frame while its panel is hidden and reports after showing it", async () => {
    const view = setup(listing(portal), {
      presentation: { embedded: true, requestedPortalId: portal.id },
    });
    await framed(view, portal.id);
    const frame = view.model.preview()?.frameKey;
    view.present({ presented: false });
    view.model.handleToggle({ open: true, portalId: portal.id, requestId: "again" });
    expect(view.calls("ui.command.result")).toEqual([]);
    view.present({ presented: true });
    await vi.waitFor(() => expect(view.calls("ui.command.result")).toHaveLength(1));
    expect(view.calls("portal.list")).toHaveLength(2);
    expect(view.model.preview()?.frameKey).toBe(frame);
    expect(fetchPortal).toHaveBeenCalledOnce();
  });

  it("expands with a history entry and restores by Escape unless pinned", async () => {
    const view = setup(listing(portal));
    const { model } = view;
    const escape = () => {
      const event = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
      model.handleKeydown(event);
      return event.defaultPrevented;
    };
    await framed(view, portal.id);
    model.setExpanded(true);
    expect(view.navigate).toHaveBeenCalledWith("portals", {
      search: "?portal=p3000&view=expanded",
    });
    expect(escape()).toBe(false);
    view.present({ routePortalId: portal.id, expanded: true });
    expect(escape()).toBe(true);
    expect(view.replace).toHaveBeenLastCalledWith("portals", { search: "?portal=p3000" });
    model.togglePin(portal);
    expect(escape()).toBe(false);
  });
});

describe("list position", () => {
  async function scrolled() {
    const history = Object.assign(new EventTarget(), { currentEntry: { key: "list" } });
    const visit = (entry: { key: string }) => {
      history.currentEntry = entry;
      history.dispatchEvent(new Event("currententrychange"));
    };
    vi.stubGlobal("navigation", history);
    let portals = [portal, other];
    const view = setup(async () => ({ portals }), {
      snapshot: { selfUser: { id: "first", name: "First" } },
    });
    await vi.waitFor(() => expect(view.model.portals()).toHaveLength(2));
    const rail = document.createElement("div");
    const size = { scrollHeight: 900, clientHeight: 300, clientWidth: 240 };
    for (const key of ["scrollHeight", "clientHeight", "clientWidth"] as const) {
      Object.defineProperty(rail, key, { get: () => size[key] });
    }
    const list = history.currentEntry;
    const release = view.model.trackInventoryScroll(rail);
    rail.scrollTop = 120;
    visit({ key: "detail" });
    expect(rail.scrollTop).toBe(0);
    return {
      view,
      rail,
      size,
      release,
      visit,
      // The router replaces the entry on Back: another object with the same key.
      back: () => visit({ ...list }),
      async rename() {
        portals = [{ ...portal, title: "Renamed" }, other];
        view.emitChanged();
        await vi.waitFor(() => expect(view.model.portals()[0]?.title).toBe("Renamed"));
      },
    };
  }

  it("returns with the history entry, once, until released", async () => {
    const { rail, release, visit, back } = await scrolled();
    back();
    expect(rail.scrollTop).toBe(120);
    release?.();
    visit({ key: "later" });
    expect(rail.scrollTop).toBe(120);
  });

  it.each([
    ["width", ({ size }) => void (size.clientWidth = 200)],
    ["length", ({ size }) => void (size.scrollHeight = 700)],
    ["rows", ({ rename }) => rename()],
    [
      "gateway account",
      async ({ view }) => {
        view.source.publish({ selfUser: { id: "second", name: "Second" } });
        expect(view.model.portals()).toEqual([]);
        await vi.waitFor(() => expect(view.model.portals()).toHaveLength(2));
      },
    ],
  ] satisfies [string, (test: Awaited<ReturnType<typeof scrolled>>) => unknown][])(
    "starts at the top after a change of %s",
    async (_, change) => {
      const test = await scrolled();
      await change(test);
      test.back();
      expect(test.rail.scrollTop).toBe(0);
    },
  );

  it("does nothing without the Navigation API", () => {
    vi.stubGlobal("navigation", undefined);
    const { model } = setup(listing(portal));
    expect(model.trackInventoryScroll(document.createElement("div"))).toBeUndefined();
  });
});

describe("closing", () => {
  it("asks first and needs write access", async () => {
    const view = setup(listing(portal));
    const { model, confirm, source } = view;
    await framed(view, portal.id);
    confirm.mockResolvedValueOnce(false);
    await model.closePortal(portal);
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({
      title: "Close Seeded app?",
      confirmLabel: "Close portal",
      danger: true,
    });
    expect(view.calls("portal.close")).toEqual([]);
    const answer = Promise.withResolvers<boolean>();
    confirm.mockReturnValueOnce(answer.promise);
    const closing = model.closePortal(portal);
    source.publish({ hello: gatewayHello(["portal.list", "portal.close"], ["operator.read"]) });
    answer.resolve(true);
    await closing;
    expect(view.calls("portal.close")).toEqual([]);
    expect(model.preview()?.closeDisabled).toBe(true);
  });

  it.each(["success", "failure"] as const)(
    "closes another portal during a held %s",
    async (outcome) => {
      const held = Promise.withResolvers<void>();
      let open: PortalSummary[] = [portal, other];
      const view = setup(async (method, params) => {
        if (method === "portal.list") {
          return { portals: open };
        }
        const { id } = params as { id: string };
        if (id === portal.id) {
          await held.promise;
        }
        open = open.filter((entry) => entry.id !== id);
        return { closed: true };
      });
      const { model, request } = view;
      await framed(view, portal.id);
      const closing = model.closePortal(portal);
      await vi.waitFor(() => expect(model.preview()?.closeDisabled).toBe(true));
      await model.closePortal(portal);
      model.selectPortal(other);
      const stale = Promise.withResolvers<unknown>();
      request.mockReturnValueOnce(stale.promise);
      view.emitChanged();
      await model.closePortal(other);
      stale.resolve({ portals: [portal, other] });
      await flushAsync();
      expect(model.portals().map(({ id }) => id)).toEqual([portal.id]);
      expect(model.preview()).toMatchObject({ closeDisabled: true, portal: { id: portal.id } });
      if (outcome === "failure") {
        held.reject(new Error("First app still open"));
        await closing;
        expect(model.preview()?.error).toContain("First app still open");
        expect(model.preview()?.closeDisabled).toBe(false);
      } else {
        held.resolve();
        await closing;
        expect(model.phase()).toBe("empty");
        expect(model.emptyReason()).toBe("none");
      }
      expect(view.calls("portal.close")).toEqual([{ id: portal.id }, { id: other.id }]);
    },
  );

  it("ignores a retired close and allows one on the new connection", async () => {
    const retired = Promise.withResolvers<unknown>();
    const view = setup(async (method) =>
      method === "portal.list" ? { portals: [portal] } : retired.promise,
    );
    const { model, source } = view;
    await framed(view, portal.id);
    const closing = model.closePortal(portal);
    await vi.waitFor(() => expect(view.calls("portal.close")).toHaveLength(1));
    source.publish({ client: gatewayClient(listing(portal)) });
    await framed(view, portal.id);
    expect(model.preview()?.closeDisabled).toBe(false);
    retired.reject(new Error("Retired close failed"));
    await closing;
    expect(model.preview()?.error).toBeNull();
  });

  it("leaves the address of a closed portal and reopens a permanent one in place", async () => {
    const permanent = { ...other, permanent: { name: "notes" } };
    let open = [portal, permanent];
    const view = setup(
      async (method, params) => {
        if (method === "portal.close") {
          const { id } = params as { id: string };
          open = open.filter((entry) => entry.id !== id);
        } else if (method === "portal.open") {
          open = [permanent];
        }
        return {
          portals: open,
          closedPermanent: open.includes(permanent)
            ? []
            : [{ name: "notes", title: permanent.title, port: permanent.port }],
        };
      },
      { presentation: { routePortalId: "notes" } },
    );
    const { model } = view;
    await framed(view, permanent.id);
    await model.closePortal(permanent);
    expect(view.confirm.mock.calls[0]?.[0].message).toContain("declared in Gateway config");
    expect(model.phase()).toBe("closed");
    expect(view.replace).not.toHaveBeenCalled();
    const closed = model.selectedClosed();
    expect(closed?.name).toBe("notes");
    model.selectClosed(closed!);
    expect(view.replace).toHaveBeenLastCalledWith("portals", { search: "?portal=notes" });
    view.present({ routePortalId: portal.id });
    await model.closePortal(portal);
    expect(view.replace).toHaveBeenLastCalledWith("portals", { search: "" });
    view.present({ routePortalId: "notes" });
    await model.reopenPortal(closed!);
    expect(view.calls("portal.open")).toEqual([{ port: other.port }]);
    await framed(view, permanent.id);
    expect(model.reopeningName()).toBeNull();
  });
});

describe("pending environment", () => {
  const embedded = (requestedEnvironmentId: string) => ({
    presentation: { embedded: true, requestedEnvironmentId },
  });

  it("polls while starting, pauses in a hidden document and ends when available", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const show = mockDocumentVisibility();
    let status: EnvironmentSummary["status"] = "starting";
    const view = setup(
      async (method) =>
        method === "environments.status" ? machine("m1", status) : { portals: [portal] },
      embedded("m1"),
    );
    const { model } = view;
    const reads = () => view.calls("environments.status").length;
    expect(model.phase()).toBe("environment");
    await vi.waitFor(() => expect(model.environmentLoading()).toBe(false));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(reads()).toBe(2);
    expect(model.environment()?.state).toBe("starting");
    show("hidden");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(reads()).toBe(2);
    status = "available";
    show("visible");
    await vi.waitFor(() => expect(model.environment()?.state).toBe("waiting-for-app"));
    await vi.advanceTimersByTimeAsync(6_000);
    expect(reads()).toBe(3);
    expect(view.calls("portal.list")).toEqual([]);
    model.handleToggle({ open: true, portalId: portal.id });
    TestBed.tick();
    await framed(view, portal.id);
    expect(model.presentation().requestedEnvironmentId).toBeNull();
  });

  it.each([
    ["error", "unavailable"],
    ["stopping", "stopping"],
  ] as const)("describes a reported %s device", async (status, state) => {
    const view = setup(async () => machine("m1", status), embedded("m1"));
    await vi.waitFor(() =>
      expect(view.model.environment()).toMatchObject({ state, canCheckAgain: true }),
    );
    await view.model.checkAgain();
    expect(view.calls("environments.status")).toHaveLength(2);
  });

  it("shows a failed status read and recovers", async () => {
    let fail = true;
    const view = setup(async () => {
      if (fail) {
        throw new Error("Synthetic environment unavailable");
      }
      return machine("m1", "available");
    }, embedded("m1"));
    await vi.waitFor(() =>
      expect(view.model.environment()).toEqual({
        state: "status-failed",
        detail: "Synthetic environment unavailable",
        canCheckAgain: true,
      }),
    );
    fail = false;
    await view.model.checkAgain();
    expect(view.model.environment()?.state).toBe("waiting-for-app");
  });

  it("reads only the last target of one turn and ignores a retired answer", async () => {
    const retired = Promise.withResolvers<unknown>();
    const view = setup(async (_method, params) => {
      const { environmentId } = params as { environmentId: string };
      return environmentId === "old" ? retired.promise : machine(environmentId, "available");
    }, embedded("old"));
    const { model } = view;
    model.handleToggle({ open: true, environmentId: "between" });
    model.handleToggle({ open: true, environmentId: "final" });
    TestBed.tick();
    await vi.waitFor(() => expect(model.environment()?.state).toBe("waiting-for-app"));
    expect(view.calls("environments.status")).toEqual([
      { environmentId: "old" },
      { environmentId: "final" },
    ]);
    retired.reject(new Error("Previous machine failed"));
    await flushAsync();
    expect(model.environment()?.state).toBe("waiting-for-app");
  });
});
