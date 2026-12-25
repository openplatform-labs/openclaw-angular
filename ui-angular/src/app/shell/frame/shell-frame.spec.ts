import { TestBed } from "@angular/core/testing";
import { loadSettings } from "@ui/app/settings.ts";
import { TERMINAL_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { ShellRegistration } from "../root/shell-registration.service";
import { createShellPart } from "./shell-part";
import { mountFrame, press, pressMod } from "./testing/frame-fixture";

const agentsList = {
  defaultId: "main",
  mainKey: "main",
  scope: "per-sender",
  agents: [{ id: "main" }],
};
const handlers = { "agents.list": () => agentsList };

describe("the navigation on a wide window", () => {
  it("collapses with the shortcut, until the next visit", async () => {
    const { frame, shown, fixture, find, context } = await mountFrame("/sessions");
    expect(frame.view().navCollapsed).toBe(false);
    expect(pressMod("b").defaultPrevented).toBe(true);
    await fixture.whenStable();
    expect(frame.view().navCollapsed).toBe(true);
    expect(find(".shell").classList).toContain("shell--nav-collapsed");
    expect(shown.navigation()).toEqual({ dialog: false, modal: false, hidden: false });
    expect(context.navigation.snapshot.navCollapsed).toBe(true);
    expect(loadSettings().navCollapsed).toBe(false);
    pressMod("b");
    await fixture.whenStable();
    expect(frame.view().navCollapsed).toBe(false);
  });

  it("gives way to a panel that leaves the page too little room, unless it was opened since", async () => {
    const { frame, resizeContent, fixture, context } = await mountFrame("/sessions");
    resizeContent(800, 1200);
    await fixture.whenStable();
    expect(frame.view().navCollapsed).toBe(true);
    expect(context.navigation.snapshot.navCollapsed).toBe(false);

    frame.toggleNavigationSurface();
    await fixture.whenStable();
    expect(frame.view().navCollapsed).toBe(false);
    resizeContent(790, 1200);
    expect(frame.view().navCollapsed).toBe(false);

    resizeContent(1100, 1200);
    resizeContent(800, 1200);
    expect(frame.view().navCollapsed).toBe(true);
  });
});

it("does not slide the navigation in when a page without one is left", async () => {
  const { find, fixture, context, shown } = await mountFrame("/usage");
  const { classList } = find(".shell");
  await vi.waitFor(() => expect(classList).toContain("shell--nav-page-hidden"));
  await context.navigateAndWait("sessions");
  await fixture.whenStable();
  expect(classList).not.toContain("shell--nav-page-hidden");
  expect(classList).toContain("shell--nav-page-shown");
  context.navigation.update({ navCollapsed: true });
  expect(shown.shellClasses()["shell--nav-page-shown"]).toBe(false);
});

describe("the navigation on a narrow window", () => {
  it("is a dialog that takes the focus, and gives it back when it closes", async () => {
    const { frame, shown, find, fixture } = await mountFrame("/sessions", { mobile: true });
    expect(shown.navigation()).toEqual({ dialog: true, modal: false, hidden: true });
    const trigger = find(".open-drawer");
    trigger.focus();
    frame.toggleNavigationSurface(trigger);
    await fixture.whenStable();
    expect(shown.navigation()).toEqual({ dialog: true, modal: true, hidden: false });
    expect(shown.drawerCoversPage()).toBe(true);
    expect(document.activeElement).toBe(find(".first-link"));
    expect(find(".shell-nav").contains(find(".toast"))).toBe(true);

    expect(press("Escape", {}, find(".first-link")).defaultPrevented).toBe(true);
    await fixture.whenStable();
    await vi.waitFor(() => expect(document.activeElement).toBe(trigger));
    expect(shown.navigation().hidden).toBe(true);
    expect(find(".toast").parentElement).toBe(find(".shell"));
  });

  it("stays open as a column when the window grows, although it was collapsed", async () => {
    const { frame, setMobile, fixture, context } = await mountFrame("/sessions", { mobile: true });
    context.navigation.update({ navCollapsed: true });
    frame.toggleNavigationSurface();
    await fixture.whenStable();
    await setMobile(false);
    expect(frame.navDrawerOpen).toBe(false);
    expect(frame.view()).toMatchObject({ mobileNavLayout: false, navCollapsed: false });
    expect(context.navigation.snapshot.navCollapsed).toBe(true);
    await setMobile(true);
    await setMobile(false);
    expect(frame.view().navCollapsed).toBe(true);
  });
});

describe("a panel whose code is not loaded", () => {
  const terminal = { ...handlers, "terminal.open": () => ({}) };

  it("opens when it has loaded, for the shortcut that was pressed before", async () => {
    const { frame, fixture, connect, context } = await mountFrame("/usage", { handlers: terminal });
    await connect();
    Object.assign(context.config.current, { terminalEnabled: true });
    frame.invalidate();
    await fixture.whenStable();
    const loaded = Promise.withResolvers<string>();
    const load = vi.fn(() => loaded.promise);
    const part = TestBed.runInInjectionContext(() =>
      createShellPart({ frame, component: "terminal", load }),
    );
    await fixture.whenStable();
    expect(load).not.toHaveBeenCalled();

    window.dispatchEvent(new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT));
    await fixture.whenStable();
    expect(frame.isShellComponentRequested("terminal")).toBe(true);
    expect(part.view()).toEqual({ status: "loading" });
    loaded.resolve("TerminalPanel");
    await vi.waitFor(() =>
      expect(part.view()).toEqual({ status: "ready", value: "TerminalPanel" }),
    );

    const repeated = vi.fn();
    window.addEventListener(TERMINAL_PANEL_TOGGLE_EVENT, repeated);
    onTestFinished(() => window.removeEventListener(TERMINAL_PANEL_TOGGLE_EVENT, repeated));
    const panel = document.createElement("openclaw-terminal-panel");
    Object.assign(panel, { available: true });
    frame.element.append(panel);
    frame.mountElement("terminalPanel", panel);
    await vi.waitFor(() => expect(repeated).toHaveBeenCalledOnce());
    expect(frame.pendingShellAction).toBeNull();
  });

  it("tells about the failure until the person closes it, and asks again after that", async () => {
    const { frame, fixture, connect, context } = await mountFrame("/usage", { handlers: terminal });
    await connect();
    Object.assign(context.config.current, { terminalEnabled: true });
    frame.invalidate();
    const load = vi.fn(async () => {
      throw new Error("broken");
    });
    const part = TestBed.runInInjectionContext(() =>
      createShellPart({ frame, component: "terminal", load }),
    );
    window.dispatchEvent(new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT));
    await vi.waitFor(() => expect(part.view()).toMatchObject({ status: "error", stale: false }));
    part.close();
    await fixture.whenStable();
    expect(part.view()).toBeNull();
    expect(frame.pendingShellAction).toBeNull();
    window.dispatchEvent(new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2));
  });
});

it("rejects a component under a tag that ui/src would not find", async () => {
  const { frame } = await mountFrame("/usage");
  expect(() => frame.mountElement("browserPanel", document.createElement("div"))).toThrow(
    "openclaw-browser-panel",
  );
});

it("names the page in the title and tells the application what is on screen", async () => {
  const { frame, connect, fixture, owner } = await mountFrame("/usage", { handlers });
  await owner.context.navigateAndWait("usage");
  await connect();
  await vi.waitFor(() => expect(owner.context.agents.state.agentsList).not.toBeNull());
  await fixture.whenStable();
  expect(document.title).toContain("Usage");
  const mounted = TestBed.inject(ShellRegistration).mounted();
  expect(mounted?.element).toBe(frame.element);
  expect(mounted?.readiness?.navigationVisible).toBe(true);
  await expect(mounted?.readiness?.navigationRendered?.()).resolves.toBe(false);
});

it("gives the document the color of a session page, while that is on screen", async () => {
  const root = document.documentElement;
  root.style.setProperty("--bg", "#102030");
  root.style.setProperty("--bg-content", "#203040");
  onTestFinished(() => {
    root.style.removeProperty("--bg");
    root.style.removeProperty("--bg-content");
  });
  const { context, find, fixture, frame } = await mountFrame("/sessions", { mobile: true });
  const color = () => root.style.backgroundColor;
  expect(color()).toBe("");
  await context.navigateAndWait("new-session");
  await vi.waitFor(() => expect(color()).toBe("rgb(32, 48, 64)"));
  const shell = find(".shell");
  shell.remove();
  frame.invalidate();
  await fixture.whenStable();
  expect(color()).toBe("");
  frame.element.append(shell);
  frame.invalidate();
  await fixture.whenStable();
  expect(color()).toBe("rgb(32, 48, 64)");
  await context.navigateAndWait("sessions");
  await vi.waitFor(() => expect(color()).toBe(""));
});

it("saves the order of the navigation on the gateway", async () => {
  const { connect, socket, context } = await mountFrame("/sessions", {
    handlers: {
      ...handlers,
      "config.get": () => ({ config: {}, hash: "one", valid: true }),
      "config.patch": () => ({ ok: true }),
      "users.self": () => ({ profile: { id: "person", displayName: "Person", emails: [] } }),
      "users.prefs.get": () => ({ status: "ok", entries: {} }),
      "users.prefs.set": () => ({ status: "ok" }),
    },
  });
  await connect();
  await vi.waitFor(() => {
    expect(context.runtimeConfig.state.configSnapshot).toBeTruthy();
    expect(context.gateway.snapshot.selfUser?.id).toBe("person");
  });
  context.navigation.update({ sidebarEntries: ["route:usage"] });
  await vi.waitFor(() =>
    expect(JSON.stringify(socket.calls("users.prefs.set"))).toContain("route:usage"),
  );
});

it("stops with its component", async () => {
  const { frame, fixture, context } = await mountFrame("/usage");
  const update = vi.spyOn(context.navigation, "update");
  frame.invalidate();
  const complete = frame.updateComplete;
  fixture.destroy();
  await expect(complete).resolves.toBe(false);
  expect(pressMod("b").defaultPrevented).toBe(false);
  expect(update).not.toHaveBeenCalled();
  expect(TestBed.inject(ShellRegistration).mounted()).toBeNull();
});
