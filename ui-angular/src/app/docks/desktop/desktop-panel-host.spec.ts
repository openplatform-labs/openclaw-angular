import type { DesktopPanelInputs } from "@ui/components/desktop/desktop-panel-inputs.ts";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { DESKTOP_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { UserFacingError } from "@ui/lib/connection-error.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import type { DesktopPanelElement } from "./desktop-panel";
import { DesktopPanelHost } from "./desktop-panel-host";
import { desktopEnvironment } from "./testing/desktop-fixtures";
import { mountDesktop } from "./testing/mount-panel";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => {
  vi.stubGlobal("localStorage", createStorageMock());
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
});

const element = (host: HTMLElement) => host as unknown as DesktopPanelElement;
const toggle = (detail?: object) =>
  window.dispatchEvent(new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT, { detail }));
/** A pane that shows the machine of its session. */
const pane = (presentation: DesktopPanelInputs["presentation"]): Partial<DesktopPanelInputs> => ({
  embedded: true,
  presented: true,
  presentation,
  requestedSource: desktopEnvironment.id,
  sessionKey: "agent:main:main",
});

/** The Gateway gives the control that the panel asks for. */
const observe = (params: unknown) => ({
  transport: "rfb",
  wsPath: "/desktop/observe",
  control: (params as { control?: boolean }).control === true,
});

describe("the element", () => {
  it("has the members of the original, which follow the inputs and can be set", async () => {
    const { host, set, settle, client } = mountDesktop({ embedded: true, presented: true });
    await settle();
    expect(element(host).client).toBe(client);
    expect(element(host).refreshOnPresentation).toBe(true);
    expect(host.hasAttribute("embedded")).toBe(true);
    expect(host.hasAttribute("documentmode")).toBe(false);
    element(host).basePath = "/ui";
    expect(element(host).basePath).toBe("/ui");
    set({ basePath: "/other", embedded: false, documentMode: true });
    await settle();
    expect(element(host).basePath).toBe("/other");
    expect(host.hasAttribute("embedded")).toBe(false);
    expect(host.hasAttribute("documentmode")).toBe(true);
  });

  it("takes a request to close before it is first drawn", () => {
    const { host, fixture } = mountDesktop();
    expect(fixture.componentInstance).toBeInstanceOf(DesktopPanelHost);
    const close = new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT, { detail: { open: false } });
    expect(() => element(host).handleToggleRequest(close)).not.toThrow();
    expect(() => fixture.componentInstance.handleToggleRequest(close)).not.toThrow();
  });

  it("says that it is there once it follows the window, and when it goes", async () => {
    const released = vi.fn();
    const { host, settle, fixture } = mountDesktop({
      mounted: () => {
        toggle({ open: true });
        return released;
      },
    });
    await settle();
    expect(host.querySelector(".bp--right")).not.toBeNull();
    expect(released).not.toHaveBeenCalled();
    fixture.destroy();
    expect(released).toHaveBeenCalledOnce();
  });
});

describe("the dock", () => {
  it("opens and closes by request, changes its side and remembers it", async () => {
    const { host, settle, byName } = mountDesktop();
    await settle();
    expect(host.childElementCount).toBe(0);
    toggle();
    await settle();
    expect(host.querySelector(".bp--right")).not.toBeNull();
    expect(byName("Dock to right")?.getAttribute("aria-pressed")).toBe("true");
    byName("Dock to bottom")?.click();
    await settle();
    expect(host.querySelector(".bp--bottom")).not.toBeNull();
    byName("Hide desktop panel")?.click();
    await settle();
    expect(host.childElementCount).toBe(0);
    toggle();
    await settle();
    expect(host.querySelector(".bp--bottom")).not.toBeNull();
  });

  it("leaves the request to the page while it is suppressed", async () => {
    const { host, set, settle, request } = mountDesktop({ suppressed: true });
    await settle();
    toggle({ open: true });
    await settle();
    expect(host.childElementCount).toBe(0);
    expect(request).not.toHaveBeenCalled();
    set({ suppressed: false });
    toggle({ open: true });
    await settle();
    expect(host.querySelector(".bp--right")).not.toBeNull();
  });

  // From desktop-panel-view.test.tsx of ui/src.
  it("keeps the refresh button while the list loads again", async () => {
    const { host, settle, byName, request } = mountDesktop(
      {},
      { "environments.list": () => ({ environments: [] }) },
    );
    await settle();
    toggle();
    await settle();
    expect(host.textContent).toContain("No desktop sources yet.");
    const refresh = byName("Refresh");
    request.mockClear();
    refresh?.click();
    await settle();
    expect(byName("Refresh")).toBe(refresh);
    refresh?.click();
    await settle();
    expect(request.mock.calls.map(([method]) => method)).toEqual([
      "environments.list",
      "environments.list",
    ]);
  });

  it("gives the focus back to the refresh button once the list is there", async () => {
    let list = Promise.resolve<unknown>({ environments: [] });
    const { settle, byName, query } = mountDesktop({}, { "environments.list": () => list });
    await settle();
    toggle();
    await settle();
    const refresh = byName("Refresh") as HTMLButtonElement;
    const answer = Promise.withResolvers<unknown>();
    list = answer.promise;
    refresh.focus();
    refresh.click();
    await settle();
    expect(refresh.disabled).toBe(true);
    expect(document.activeElement).toBe(query(".desktop-content"));
    answer.reject(new Error("Offline"));
    await settle();
    expect(query(".desktop-note").textContent).toContain("Offline");
    expect(document.activeElement).toBe(refresh);
  });

  it("keeps the focus in the panel while it signs in, and nothing of the password", async () => {
    const asked = {
      code: "INVALID_REQUEST",
      message: "macOS account credentials are required",
      details: { code: "DESKTOP_CREDENTIALS_REQUIRED", auth: "ard-account" },
    };
    const sent: unknown[] = [];
    // A machine of its own takes the account; a cloud worker has none.
    const computer = { id: "gateway", type: "local", status: "available", desktop: true };
    const inputs = { ...pane({ platform: "desktop" }), requestedSource: computer.id };
    const { host, settle, query } = mountDesktop(inputs, {
      "environments.status": () => computer,
      "desktop.observe": (params) => {
        sent.push((params as { credentials?: object }).credentials);
        return Promise.reject(new GatewayRequestError(asked));
      },
    });
    await settle();
    const field = (name: string) => query<HTMLInputElement>(`input[name="${name}"]`);
    await vi.waitFor(() => expect(field("password")).not.toBeNull());
    field("username").value = "operator";
    field("password").value = "only-in-memory";
    field("password").focus();
    query<HTMLFormElement>("form").requestSubmit();
    expect(document.activeElement).toBe(query(".desktop-content"));
    await settle();
    expect(sent).toEqual([undefined, { username: "operator", password: "only-in-memory" }]);
    expect(field("username").value).toBe("operator");
    expect(field("password").value).toBe("");
    expect(host.outerHTML).not.toContain("only-in-memory");
  });

  it("names the sessions of a machine from the complete list of this Gateway", async () => {
    const { settle, query, roster } = mountDesktop(
      {},
      {
        "environments.list": () => ({
          environments: [
            {
              ...desktopEnvironment,
              worker: { ...desktopEnvironment.worker, attachedSessionIds: ["run-1", "run-2"] },
            },
          ],
        }),
      },
    );
    await settle();
    toggle();
    await settle();
    const names = () =>
      [...query(".desktop-environment__sessions").children].map((session) => [
        session.textContent.trim(),
        session.getAttribute("data-identifier"),
      ]);
    expect(names()).toEqual([
      ["run-1", "true"],
      ["run-2", "true"],
    ]);
    const rows = [{ key: "agent:main:plan", sessionId: "run-1", label: "Plan the trip" }];
    roster.update(rows);
    await settle();
    expect(names()).toEqual([
      ["Plan the trip", null],
      ["run-2", "true"],
    ]);
    roster.update(rows, { cached: true });
    await settle();
    expect(names()[0]).toEqual(["run-1", "true"]);
  });

  it("says why there is no picture, and tries again", async () => {
    const connect = () => Promise.reject(new UserFacingError("The screen could not be drawn"));
    const { settle, query, host, request } = mountDesktop({
      desktopClientFactory: () => ({ connect }),
    });
    await settle();
    toggle();
    await settle();
    query(".desktop-environment button").click();
    await settle();
    expect(query(".desktop-status").textContent).toContain("The screen could not be drawn");
    request.mockClear();
    query<HTMLButtonElement>(".desktop-status button").click();
    await settle();
    expect(request).toHaveBeenCalledWith("desktop.observe", expect.anything());
    expect(host.querySelector(".desktop-status")).not.toBeNull();
  });

  it("keeps the focus in the panel when the button that connects goes away", async () => {
    const { settle, query, byName } = mountDesktop({}, { "desktop.observe": observe });
    await settle();
    toggle();
    await settle();
    const connect = query<HTMLButtonElement>(".desktop-environment button");
    connect.focus();
    connect.click();
    await settle();
    expect(document.activeElement).toBe(query(".desktop-content"));

    // The button over the screen goes away, too.
    const takeControl = query<HTMLButtonElement>(".desktop-stage__take-control");
    takeControl.focus();
    takeControl.click();
    await settle();
    expect(document.activeElement).toBe(query(".desktop-content"));

    const release = byName("Switch to view only");
    release?.focus();
    release?.click();
    await settle();
    expect(release?.isConnected).toBe(false);
    expect(document.activeElement).toBe(query(".desktop-content"));
  });
});

describe("the bar of a chat pane", () => {
  const openMenu = async (panel: ReturnType<typeof mountDesktop>) => {
    panel.byName("Desktop actions")?.click();
    await panel.settle();
    return [...panel.host.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  };
  const nameOf = (row: Element) => row.textContent.replace(/\s+/gu, " ").trim();

  it("has the machine, control, the window and a menu with the rest", async () => {
    const onToggleExpanded = vi.fn();
    const panel = mountDesktop(
      pane({ platform: "desktop", onToggleExpanded, openWindowHref: "/focus/desktop?source=x" }),
    );
    await panel.settle();
    expect(panel.host.querySelector(".desktop-toolbar--connection")).toBeNull();
    expect(panel.query(".desktop-rail__name").textContent).toBe(desktopEnvironment.id);
    expect(panel.query(".desktop-rail__dot").getAttribute("aria-label")).toBe("Connected");
    expect(panel.query(".desktop-rail__control").textContent.trim()).toBe("Take control");
    panel.byName("Expand panel")?.click();
    expect(onToggleExpanded).toHaveBeenCalledOnce();
    const link = panel.query<HTMLAnchorElement>("a.desktop-open-window");
    expect([link.getAttribute("href"), link.target, link.rel]).toEqual([
      "/focus/desktop?source=x",
      "_blank",
      "noopener",
    ]);

    const rows = await openMenu(panel);
    expect(rows.map(nameOf)).toEqual([
      "Fit",
      "Actual size",
      "Fit height",
      "Fit width",
      "Disconnect",
    ]);
    rows[2]?.click();
    await panel.settle();
    expect(panel.screen.handle.setSizingMode).toHaveBeenLastCalledWith("fit-height");
  });

  it("gives the focus to the button that connects again after the menu disconnected", async () => {
    const panel = mountDesktop(pane({ platform: "desktop" }));
    await panel.settle();
    const rows = await openMenu(panel);
    rows.at(-1)?.focus();
    rows.at(-1)?.click();
    await panel.settle();
    expect(panel.screen.handle.disconnect).toHaveBeenCalled();
    expect(panel.host.querySelector(".desktop-connection-rail")).not.toBeNull();
    expect(panel.query(".desktop-status-surface").textContent).toContain("Reconnect");
    expect(nameOf(document.activeElement!)).toBe("Reconnect");
  });

  it("says on a phone who controls the machine, and has the size beside the menu", async () => {
    const panel = mountDesktop(pane({ platform: "mobile", openWindowHref: "/focus/desktop" }), {
      "desktop.observe": observe,
    });
    await panel.settle();
    expect(panel.query(".desktop-rail__host").textContent).toBe("View only");
    const surface = panel.query(".desktop-surface");
    panel.query<HTMLButtonElement>(".desktop-rail__control").click();
    await panel.settle();
    expect(panel.query(".desktop-rail__host").textContent).toBe("Controlling");
    expect(panel.query(".desktop-rail__control").textContent.trim()).toBe("View only");
    expect(panel.query(".desktop-surface")).toBe(surface);
    expect(panel.query(".desktop-sizing-menu__trigger").textContent).toContain("Fit");
    const rows = await openMenu(panel);
    expect(rows.map(nameOf)).toEqual(["Open desktop in new window", "Disconnect"]);
    expect(rows[0]?.getAttribute("href")).toBe("/focus/desktop");
  });

  it("gives the focus back to the button for control, unless the person went on", async () => {
    let answer = Promise.withResolvers<void>();
    const panel = mountDesktop(pane({ platform: "desktop" }), {
      "desktop.observe": async (params) => {
        await answer.promise;
        return observe(params);
      },
    });
    answer.resolve();
    await panel.settle();
    const control = panel.query<HTMLButtonElement>(".desktop-rail__control");
    await vi.waitFor(() => expect(control.disabled).toBe(false));
    const press = async () => {
      answer = Promise.withResolvers();
      control.focus();
      control.click();
      await panel.settle();
      expect(control.disabled).toBe(true);
      expect(document.activeElement).toBe(panel.query(".desktop-content"));
    };
    await press();
    answer.resolve();
    await vi.waitFor(() => expect(control.disabled).toBe(false));
    expect(nameOf(control)).toBe("Back to viewing");
    expect(document.activeElement).toBe(control);

    await press();
    const more = panel.byName("Desktop actions");
    more?.focus();
    answer.resolve();
    await vi.waitFor(() => expect(control.disabled).toBe(false));
    expect(nameOf(control)).toBe("Take control");
    expect(document.activeElement).toBe(more);
  });

  it("connects to another machine without a word about the control of the last one", async () => {
    const panel = mountDesktop(pane({ platform: "desktop" }), {
      "environments.status": (params) =>
        (params as { environmentId: string }).environmentId === desktopEnvironment.id
          ? desktopEnvironment
          : new Promise(() => {}),
      "desktop.observe": observe,
    });
    await panel.settle();
    panel.query<HTMLButtonElement>(".desktop-rail__control").click();
    await panel.settle();
    expect(panel.query(".desktop-rail__control").textContent.trim()).toBe("Back to viewing");

    panel.set({ requestedSource: "worker-desktop-2" });
    await panel.settle();
    expect(panel.host.querySelector(".desktop-control-transition")).toBeNull();
    expect(panel.query(".desktop-status-surface.overlay").textContent).toContain("Connecting");
  });

  it("shows the start of the machine in place of the picture", async () => {
    const panel = mountDesktop(pane({ platform: "desktop" }), {
      "desktop.observe": () => new Promise(() => {}),
    });
    await panel.settle();
    const status = panel.query(".desktop-status-surface.overlay");
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toContain("Connecting");
    expect(status.querySelector("app-spinner")).not.toBeNull();
    expect(panel.query<HTMLButtonElement>(".desktop-rail__control").disabled).toBe(true);
  });
});

describe("the window", () => {
  it("has a way back in every state, and controls below the picture", async () => {
    const onDocumentClose = vi.fn();
    const list = Promise.withResolvers<unknown>();
    const panel = mountDesktop(
      { documentMode: true, onDocumentClose },
      { "environments.list": () => list.promise },
    );
    await panel.settle();
    panel.byName("Back")?.click();
    expect(onDocumentClose).toHaveBeenCalledOnce();
    list.resolve({ environments: [desktopEnvironment] });
    await panel.settle();
    panel.query(".desktop-environment button").click();
    await panel.settle();
    expect(panel.query(".desktop-document").getAttribute("aria-label")).toBe("Desktop");
    expect(panel.host.querySelector(".desktop-toolbar")).toBeNull();
    expect(panel.host.querySelectorAll(".desktop-touch-action, .desktop-sizing")).toHaveLength(6);
    panel.byName("Back")?.click();
    expect(onDocumentClose).toHaveBeenCalledTimes(2);
  });
});
