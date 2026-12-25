import { TestBed } from "@angular/core/testing";
import type { loadFocusDashboard } from "@ui/app/app-root-focus.ts";
import { gatewayClient, gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { DASHBOARD_LOADER, FocusDocumentService } from "./focus-document.service";
import { setupRoot, type RootFixtureOptions } from "./testing/root-fixture";

const dashboard = {
  status: "valid",
  basePath: "",
  target: { kind: "dashboard", route: { pathname: "/dashboard/main/1", search: "", hash: "" } },
} as const;

function setup(options: RootFixtureOptions) {
  const load = vi.fn<typeof loadFocusDashboard>();
  const fixture = setupRoot(options);
  TestBed.overrideProvider(DASHBOARD_LOADER, { useValue: async () => load });
  return { ...fixture, load, focus: TestBed.inject(FocusDocumentService) };
}

describe("dashboard", () => {
  it("reads the session once, after the application started", async () => {
    const started = Promise.withResolvers<void>();
    const { focus, load } = setup({ focusLocation: dashboard, start: () => started.promise });
    load.mockResolvedValue({ kind: "not-found" });
    const loaded = focus.loadDashboard();
    void focus.loadDashboard();
    await Promise.resolve();
    expect(load).not.toHaveBeenCalled();
    expect(focus.dashboard()).toEqual({ kind: "loading" });
    started.resolve();
    await loaded;
    expect(load).toHaveBeenCalledOnce();
    expect(load.mock.calls[0]?.[1]).toBe(dashboard.target);
    expect(focus.dashboard()).toEqual({ kind: "not-found" });
  });

  it("ends the read with the application", async () => {
    const reading = Promise.withResolvers<Awaited<ReturnType<typeof loadFocusDashboard>>>();
    const { focus, load } = setup({ focusLocation: dashboard });
    load.mockReturnValue(reading.promise);
    const loaded = focus.loadDashboard();
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    TestBed.resetTestingModule();
    expect(load.mock.calls[0]?.[2].aborted).toBe(true);
    reading.resolve({ kind: "not-found" });
    await loaded;
    expect(focus.dashboard()).toEqual({ kind: "loading" });
  });

  it("says that its code could not load", async () => {
    setupRoot({ focusLocation: dashboard });
    TestBed.overrideProvider(DASHBOARD_LOADER, {
      useValue: () => Promise.reject(new Error("no chunk")),
    });
    const focus = TestBed.inject(FocusDocumentService);
    await focus.loadDashboard();
    expect(focus.dashboard()).toEqual({
      kind: "error",
      message: expect.stringContaining("no chunk"),
    });
  });

  it("reads nothing for other windows or after a failed start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const other = setup({});
    await other.focus.loadDashboard();
    expect(other.load).not.toHaveBeenCalled();
    expect(other.focus.panel()).toBeNull();
    TestBed.resetTestingModule();
    const broken = setup({
      focusLocation: dashboard,
      start: () => Promise.reject(new Error("no storage")),
    });
    await broken.focus.loadDashboard();
    expect(broken.load).not.toHaveBeenCalled();
  });
});

describe("panels", () => {
  const window = (kind: "terminal" | "desktop") =>
    ({
      status: "valid",
      basePath: "",
      target: kind === "terminal" ? { kind } : { kind, control: false, selector: null },
    }) as const;

  it("keeps the client of an open terminal while the connection is lost", () => {
    const client = Object.assign(gatewayClient(), { recoveryScope: "scope" });
    const hello = gatewayHello(["terminal.open"]);
    const { focus, gateway } = setup({ focusLocation: window("terminal"), terminalEnabled: true });
    expect(focus.panel()).toMatchObject({ connecting: true, available: false, unavailable: false });
    gateway.publish({ phase: "connected", client, hello, assistantAgentId: "Main" });
    expect(focus.panel()).toEqual({
      kind: "terminal",
      client,
      connected: true,
      available: true,
      agentId: "main",
      connecting: false,
      unavailable: false,
    });
    gateway.publish({ phase: "reconnecting", hello: null, lastError: "lost" });
    expect(focus.panel()).toMatchObject({ client, connected: false, available: true });
    gateway.publish({ phase: "stopped", client: null });
    expect(focus.panel()).toMatchObject({ client: null, available: false, unavailable: true });
  });

  it("gives a desktop no client without a connection, and says when it is not offered", () => {
    const client = gatewayClient();
    const { focus, gateway } = setup({
      focusLocation: window("desktop"),
      snapshot: { phase: "connected", client, hello: gatewayHello(["desktop.observe"]) },
    });
    expect(focus.panel()).toMatchObject({ client, available: true });
    gateway.publish({ hello: gatewayHello() });
    expect(focus.panel()).toMatchObject({ available: false, unavailable: true });
    gateway.publish({ phase: "reconnecting", hello: null, lastError: null });
    expect(focus.panel()).toMatchObject({ client: null, connecting: true, unavailable: false });
  });
});

it("closes a window by going back", () => {
  const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
  vi.spyOn(window.history, "length", "get").mockReturnValue(2);
  const { focus } = setup({ focusLocation: { status: "unsupported", basePath: "" } });
  expect(focus.offersClose).toBe(true);
  focus.close();
  expect(back).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});
