import { getDebugNode } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  DESKTOP_PANEL_TOGGLE_EVENT,
  TERMINAL_PANEL_TOGGLE_EVENT,
} from "@ui/components/panel-toggle-contract.ts";
import { requestDebugOverlayToggle } from "@ui/pages/debug/debug-overlay-contract.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { startApp, type StartupAppOptions } from "../../../core/bootstrap/testing/startup-app";
import { TERMINAL_RENDERER } from "../../../docks/terminal/renderer";
import { createRendererDouble } from "../../../docks/terminal/testing/mount-panel";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { SessionProgressHovercardProvider } from "../../../shared/session-view/hovercard/session-progress-hovercard-provider";
import { AppShell } from "../../app-shell.component";
import { press, pressMod, stubLayout } from "../../frame/testing/frame-fixture";
import { SidebarSessionsRegistry } from "../session-data/sidebar-sessions-registry";
import { page } from "../session-data/testing/sidebar-fixture";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

/** The shell with its real sidebar and empty pages, on a scripted gateway. */
async function openShell(
  url: string,
  { phone = false, ...options }: StartupAppOptions & { phone?: boolean } = {},
) {
  const app = startApp(url, {
    ...options,
    handlers: {
      "sessions.list": () => page([]),
      "sessions.subscribe": () => ({ subscribed: true }),
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main", name: "Main" }],
      }),
      ...options.handlers,
    },
  });
  stubLayout();
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), {
      media,
      matches: phone && media.includes("max-width: 768px"),
    }),
  );
  const fixture = TestBed.createComponent(AppShell);
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  onTestFinished(() => element.remove());
  fixture.autoDetectChanges();
  await app.connect();
  const find = (selector: string) => element.querySelector<HTMLElement>(selector);
  const get = (selector: string) => {
    const found = find(selector);
    if (!found) {
      throw new Error(`Nothing matches ${selector}.`);
    }
    return found;
  };
  await vi.waitFor(() => expect(find("openclaw-app-sidebar aside")).not.toBeNull());
  return { ...app, fixture, element, find, get };
}

it("goes from page to page with the pins of the sidebar", async () => {
  const { context, find, get } = await openShell("/usage");
  context.navigation.update({ sidebarEntries: ["route:usage", "route:systems"] });
  const pin = (route: string) => `.sidebar-rail [data-sidebar-entry="route:${route}"] a`;
  await vi.waitFor(() => expect(find(pin("systems"))).not.toBeNull());
  expect(get(pin("usage")).getAttribute("aria-current")).toBe("page");
  get(pin("systems")).click();
  await vi.waitFor(() => expect(window.location.pathname).toBe("/systems"));
  await vi.waitFor(() => expect(get(pin("systems")).getAttribute("aria-current")).toBe("page"));
  expect(get(pin("usage")).hasAttribute("aria-current")).toBe(false);
});

it("starts with a link to the page, and names its regions", async () => {
  const { get, element } = await openShell("/sessions");
  const skip = get(".shell a");
  expect(skip.getAttribute("href")).toBe("#control-ui-main");
  expect(get("main").id).toBe("control-ui-main");
  expect(element.querySelectorAll("main")).toHaveLength(1);
  expect(get(".shell-nav").hasAttribute("role")).toBe(false);
  expect(get(".sidebar-resizer").getAttribute("aria-label")).toBe("Resize sidebar");
});

it("collapses to the rail with the shortcut and with its button", async () => {
  const { get } = await openShell("/sessions");
  const shell = get(".shell");
  expect(shell.classList).not.toContain("shell--nav-collapsed");
  pressMod("b");
  await vi.waitFor(() => expect(shell.classList).toContain("shell--nav-collapsed"));
  expect(get("nav.sidebar-rail")).toBeInstanceOf(HTMLElement);
  pressMod("b");
  await vi.waitFor(() => expect(shell.classList).not.toContain("shell--nav-collapsed"));
  await vi.waitFor(() => get(".sidebar-session-toolbar__collapse").click());
  await vi.waitFor(() => expect(shell.classList).toContain("shell--nav-collapsed"));
});

it("is a drawer on a phone, which covers the page until Escape", async () => {
  const { find, get } = await openShell("/usage", { phone: true });
  const drawer = get(".shell-nav");
  expect(find(".sidebar-resizer")).toBeNull();
  expect(drawer.getAttribute("role")).toBe("dialog");
  expect(drawer.inert).toBe(true);
  const toggle = get("openclaw-app-topbar .mobile-nav-toggle");
  // jsdom applies the stylesheet, but not its media queries.
  toggle.style.setProperty("display", "inline-flex", "important");
  toggle.focus();
  toggle.click();
  await vi.waitFor(() => expect(drawer.inert).toBe(false));
  expect(drawer.getAttribute("aria-modal")).toBe("true");
  expect(get("main").inert).toBe(true);
  expect(get("openclaw-app-topbar").inert).toBe(true);
  await vi.waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));

  press("Escape");
  await vi.waitFor(() => expect(drawer.inert).toBe(true));
  expect(get("main").inert).toBe(false);
  await vi.waitFor(() => expect(document.activeElement).toBe(toggle));

  toggle.click();
  await vi.waitFor(() => expect(drawer.inert).toBe(false));
  get(".shell-nav-backdrop").click();
  await vi.waitFor(() => expect(drawer.inert).toBe(true));
});

it("closes the drawer after a page was chosen in it, not after a section", async () => {
  const { context, find, get } = await openShell("/sessions", { phone: true });
  context.navigation.update({ sidebarEntries: ["route:systems", "route:usage"] });
  get("openclaw-app-topbar .mobile-nav-toggle").click();
  const drawer = get(".shell-nav");
  await vi.waitFor(() => expect(drawer.inert).toBe(false));
  const pin = (route: string) => `.sidebar-rail [data-sidebar-entry="route:${route}"] a`;
  await vi.waitFor(() => expect(find(pin("usage"))).not.toBeNull());
  get(pin("systems")).click();
  await vi.waitFor(() => expect(window.location.pathname).toBe("/systems"));
  expect(drawer.inert).toBe(false);
  get(pin("usage")).click();
  await vi.waitFor(() => expect(window.location.pathname).toBe("/usage"));
  await vi.waitFor(() => expect(drawer.inert).toBe(true));
});

it("gives its place to the navigation of the settings", async () => {
  const { find } = await openShell("/config");
  await vi.waitFor(() => expect(find("app-lazy-settings-sidebar")).not.toBeNull());
  expect(find(".shell")?.classList).toContain("shell--settings");
});

it("has controls in the title bar of the macOS application", async () => {
  Object.assign(window, { __OPENCLAW_NATIVE_WEB_CHROME__: true });
  document.documentElement.classList.add("openclaw-native-macos");
  onTestFinished(() => {
    document.documentElement.classList.remove("openclaw-native-macos");
    Reflect.deleteProperty(window, "__OPENCLAW_NATIVE_WEB_CHROME__");
  });
  const { find, get } = await openShell("/sessions");
  const controls = ".shell > openclaw-macos-titlebar-controls";
  await vi.waitFor(() => expect(find(`${controls} nav`)).not.toBeNull());
  const toggle = get(`${controls} .macos-titlebar-controls__sidebar`);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  toggle.click();
  await vi.waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("false"));
  expect(get(".shell").classList).toContain("shell--nav-collapsed");
  expect(get(`${controls} .macos-titlebar-controls__forward`)).toHaveProperty("disabled", true);
  const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
  const backButton = get(`${controls} .macos-titlebar-controls__back`);
  backButton.click();
  expect(back).toHaveBeenCalledTimes(backButton.hasAttribute("disabled") ? 0 : 1);
});

it("opens the terminal as a dock of the shell", async () => {
  onTestFinished(installDialogPolyfill());
  const { context, find, get } = await openShell("/usage", {
    handlers: { "terminal.open": () => ({}) },
    prepare: () =>
      TestBed.overrideProvider(TERMINAL_RENDERER, { useValue: createRendererDouble().renderer }),
  });
  expect(find("openclaw-terminal-panel")).toBeNull();
  Object.assign(context.config.current, { terminalEnabled: true });
  window.dispatchEvent(new CustomEvent(TERMINAL_PANEL_TOGGLE_EVENT));
  await vi.waitFor(
    () => expect(find("app-shell-terminal openclaw-terminal-panel .tp--bottom")).not.toBeNull(),
    10_000,
  );
  expect(get("app-shell-terminal").parentElement).toBe(get(".shell"));
});

it("opens the remote desktop as a dock of the shell", async () => {
  onTestFinished(installDialogPolyfill());
  const { find, get } = await openShell("/usage", {
    handlers: {
      "desktop.observe": () => ({}),
      "environments.list": () => ({ environments: [] }),
    },
  });
  expect(find("openclaw-desktop-panel")).toBeNull();
  window.dispatchEvent(new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT));
  await vi.waitFor(
    () => expect(find("app-shell-desktop openclaw-desktop-panel .bp--right")).not.toBeNull(),
    10_000,
  );
  expect(get("app-shell-desktop").parentElement).toBe(get(".shell"));
});

it("stands inside the hover cards of sessions, which read the rows of the sidebar", async () => {
  const { get } = await openShell("/usage");
  const provider = get(".shell").parentElement!;
  expect(provider.localName).toBe("openclaw-session-progress-hovercard-provider");
  const { sidebar } = getDebugNode(provider)!.componentInstance as SessionProgressHovercardProvider;
  expect(sidebar()).toBe(TestBed.inject(SidebarSessionsRegistry).owner());
  expect(sidebar()).not.toBeNull();
});

it("opens the debug overlay above every page, once", async () => {
  const { context, find } = await openShell("/usage");
  const overlays = () => document.querySelectorAll("aside.debug-overlay").length;
  expect(find("openclaw-debug-overlay")).toBeNull();
  requestDebugOverlayToggle();
  await vi.waitFor(() => expect(overlays()).toBe(1), 10_000);
  context.navigate("sessions");
  await vi.waitFor(() => expect(window.location.pathname).toBe("/sessions"));
  expect(overlays()).toBe(1);
  requestDebugOverlayToggle();
  await vi.waitFor(() => expect(overlays()).toBe(0));
});
