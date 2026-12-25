import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { row } from "../session-data/testing/sidebar-fixture";
import {
  dataTransfer,
  drag,
  mountSidebar,
  railLink,
  railOrder,
  railPin,
  setMedia,
  TWO_AGENTS,
} from "./testing/sidebar-frame-fixture";

const PINS = ".sidebar-rail__pins";
const HOME = ".sidebar-footer-bar__home";
const view = (name: "sessions" | "online") => `[data-navigation-view="${name}"]`;
const phone = (query: string) => query.includes("max-width");

function outbox(key: string, total = 2) {
  return {
    total,
    attentionCountForSession: (candidate: string) => (candidate === key ? total : 0),
    hasSessionDraft: (candidate: string) => total > 0 && candidate === key,
  };
}

describe("the frame", () => {
  it("has the rail, the list of sessions and the footer", async () => {
    const { get, all, until } = await mountSidebar({ rows: () => [row("Release notes")] });
    expect(get("aside.sidebar--rail > app-sidebar-rail nav").getAttribute("aria-label")).toBe(
      "Pages",
    );
    await until(() =>
      expect(get(".sidebar-session-content").textContent).toContain("Release notes"),
    );
    expect(all(".sidebar-footer-bar button").length).toBeGreaterThanOrEqual(4);
    expect(get(".sidebar-identity-card__name").textContent.trim()).toBe("Owner");
    expect(get("openclaw-sidebar-attention button")).toBeInstanceOf(HTMLButtonElement);
  });

  it("reports itself and the open view, and forgets both when it goes", async () => {
    const mounted = await mountSidebar();
    const { host, get, update, fixture } = mounted;
    expect(host.owner.activeNavigationViewElement()).toBe(get(view("sessions")));
    await update({ navigationVisible: false });
    expect(host.owner.activeNavigationViewElement()).toBeUndefined();
    await update({ navigationVisible: true });
    expect(host.owner.activeNavigationViewElement()).toBe(get(view("sessions")));
    fixture.destroy();
    expect(host.owner.activeNavigationViewElement()).toBeUndefined();
  });

  it("offers the menu of the browser only where text can be edited", async () => {
    const { get } = await mountSidebar();
    const contextMenu = (target: Element) => {
      const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const input = get(".sidebar-shell").appendChild(document.createElement("input"));
    expect(contextMenu(get(".sidebar-shell"))).toBe(true);
    expect(contextMenu(input)).toBe(false);
  });

  it("shows placeholders while the first connection is made", async () => {
    const { all, update } = await mountSidebar({ inputs: { connectionPending: true } });
    expect(all(".sidebar-shell__content[aria-busy=true]")).toHaveLength(1);
    expect(all(".sidebar-session-content")).toHaveLength(0);
    await update({ connectionPending: false });
    expect(all(".sidebar-shell__content[aria-busy]")).toHaveLength(0);
    expect(all(".sidebar-session-content")).toHaveLength(1);
  });

  it("puts the section of a page in the place of the sessions", async () => {
    const { all, until } = await mountSidebar({
      url: "/cron",
      handlers: { "cron.list": () => ({ jobs: [], total: 0, offset: 0, limit: 200 }) },
      inputs: { activeRouteId: "cron" },
    });
    await TestBed.inject(Router).navigateByUrl("/cron");
    await until(() => expect(all("app-sidebar-automations")).toHaveLength(1));
    expect(all(".sidebar-session-content")).toHaveLength(0);
    await TestBed.inject(Router).navigateByUrl("/chat");
    await until(() => expect(all(".sidebar-session-content")).toHaveLength(1));
  });

  it("names a branch of a development build", async () => {
    const { get, all, update } = await mountSidebar();
    expect(all(".sidebar-footer-branch")).toHaveLength(0);
    await update({ devGitBranch: "topic/rail" });
    expect(get(".sidebar-footer-branch__name").textContent).toBe("topic/rail");
  });
});

describe("the two lists", () => {
  it("changes the list and expands a collapsed sidebar", async () => {
    const toggle = vi.fn(() =>
      mounted.inputs.update((value) => ({
        ...value,
        navigationCollapsed: !value.navigationCollapsed,
      })),
    );
    const mounted = await mountSidebar({ inputs: { onToggleSidebar: toggle } });
    const { host, click, get, inputs, update } = mounted;
    for (const name of ["online", "online", "sessions"] as const) {
      await click(view(name));
      expect(host.owner.navigationView).toBe(name);
      expect(get(view(name)).getAttribute("aria-pressed")).toBe("true");
      expect(host.owner.activeNavigationViewElement()).toBe(get(view(name)));
    }
    expect(toggle).not.toHaveBeenCalled();
    await update({ navigationCollapsed: true });
    expect(get(view("sessions")).getAttribute("aria-pressed")).toBe("false");
    await click(view("online"));
    expect(toggle).toHaveBeenCalledOnce();
    expect(inputs().navigationCollapsed).toBe(false);
  });

  it("goes to the activity of the people, and back to the open session", async () => {
    const { click, onNavigate, update } = await mountSidebar();
    await click(view("online"));
    expect(onNavigate).toHaveBeenLastCalledWith("activity");
    await TestBed.inject(Router).navigateByUrl("/activity");
    await update({ activeRouteId: "activity" });
    await click(view("sessions"));
    expect(onNavigate).toHaveBeenLastCalledWith(
      "chat",
      expect.objectContaining({ pathname: expect.any(String) }),
    );
  });

  it("leaves the drawer of a phone open, whatever the desktop remembers", async () => {
    const toggle = vi.fn();
    const { host, click, onNavigate } = await mountSidebar({
      media: () => true,
      inputs: { navigationCollapsed: true, onToggleSidebar: toggle },
    });
    await click(view("sessions"));
    await click(view("online"));
    expect(host.owner.navigationView).toBe("online");
    expect(toggle).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
  });
});

describe("Home on the rail", () => {
  const key = "agent:main:main";
  const chat = { "chat.history": () => ({ messages: [] }), "chat.send": () => ({}) };

  it("shows only a run or something unread, also with a draft", async () => {
    let home = row("main", { status: "done", unread: false });
    const { all, emit, settle } = await (async () => {
      const mounted = await mountSidebar({
        rows: () => [home],
        inputs: { storedOutboxes: outbox(key), navigationCollapsed: true },
      });
      return {
        ...mounted,
        emit: () =>
          mounted.socket.current().emit("sessions.changed", {
            sessionKey: key,
            agentId: "main",
            reason: "patch",
            ts: Date.now(),
            session: home,
          }),
      };
    })();
    for (const [status, unread, labels] of [
      ["queued", false, []],
      ["queued", true, ["Unread"]],
      ["running", true, ["Active run"]],
      ["done", true, ["Unread"]],
      ["done", false, []],
    ] as const) {
      const hasActiveRun = status === "queued" || status === "running";
      home = row("main", { status, unread, hasActiveRun, updatedAt: Date.now() });
      emit();
      await settle();
      expect(
        all(`${HOME} [role="img"]`).map((image) => image.getAttribute("aria-label")),
        `${status} ${unread}`,
      ).toEqual(labels);
    }
  });

  it("is the current page while the chat page shows it", async () => {
    const { get, update } = await mountSidebar();
    for (const [activeRouteId, sessionKey, expected] of [
      ["chat", key, "page"],
      ["chat", "main", "page"],
      ["chat", "agent:main:mine", null],
      ["usage", key, null],
    ] as const) {
      await update({ activeRouteId, sessionKey });
      expect(get(HOME).getAttribute("aria-current"), `${activeRouteId} ${sessionKey}`).toBe(
        expected,
      );
    }
  });

  it("is pressed while its dock is open", async () => {
    const { context, get, until } = await mountSidebar();
    let homeOpen = true;
    context.assistantDock.attach({
      get homeOpen() {
        return homeOpen;
      },
      openSessionKey: null,
      openSession: vi.fn(),
      closeSession: vi.fn(),
      openHomePage: vi.fn(),
    });
    await until(() => expect(get(HOME).getAttribute("aria-pressed")).toBe("true"));
    homeOpen = false;
    context.assistantDock.notify();
    await until(() => expect(get(HOME).getAttribute("aria-pressed")).toBe("false"));
  });

  it.each([false, true])(
    "collapses the sidebar, which the other shortcuts leave alone (phone: %s)",
    async (mobile) => {
      const toggle = vi.fn();
      const mounted = await mountSidebar({
        ...(mobile ? { media: phone } : {}),
        handlers: chat,
        rows: () => [row("mine")],
        inputs: {
          onToggleSidebar: toggle,
          sidebarEntries: ["session-rail:agent:main:mine", "route:usage", "person:other"],
        },
      });
      // As the shell does when it opens the drawer.
      mounted.context.sessions.setNavigationRosterVisible(true);
      await mounted.until(() => expect(railOrder(mounted)).toHaveLength(4));
      for (const { dataset } of mounted.all(".sidebar-rail__pin")) {
        await mounted.click(railLink(mounted, dataset["sidebarEntry"] ?? ""));
      }
      expect(mounted.onNavigate).toHaveBeenCalledTimes(3);
      expect(toggle).not.toHaveBeenCalled();
      expect(mounted.get<HTMLButtonElement>(HOME).disabled).toBe(false);
      await mounted.click(HOME);
      expect(toggle).toHaveBeenCalledTimes(mobile ? 0 : 1);
    },
  );
});

describe("the pins on the rail", () => {
  const mine = "session-rail:agent:main:mine";

  it("follow the saved order, pages first, and go to their page", async () => {
    const mounted = await mountSidebar({
      inputs: { sidebarEntries: ["route:usage", "route:cron", "person:other"] },
    });
    expect(railOrder(mounted)).toEqual(["route:usage", "route:cron", "more", "person:other"]);
    const usage = railLink(mounted, "route:usage");
    expect(usage.getAttribute("href")).toBe("/usage");
    await mounted.click(usage);
    expect(mounted.onNavigate).toHaveBeenLastCalledWith("usage", undefined);
    await mounted.update({ activeRouteId: "usage" });
    expect(railLink(mounted, "route:usage")).toBe(usage);
    expect(usage.getAttribute("aria-current")).toBe("page");
    expect(mounted.get("[data-rail-more]").classList).not.toContain("nav-item--active");
    await mounted.update({ sidebarEntries: [] });
    expect(mounted.get("[data-rail-more]").classList).toContain("nav-item--active");
  });

  it("hide what is not available without forgetting it", async () => {
    const sidebarEntries = ["route:usage", "plugin:missing/navigation", "route:cron"];
    const mounted = await mountSidebar({
      inputs: { enabledRouteIds: ["chat", "cron"], sidebarEntries },
    });
    expect(railOrder(mounted)).toEqual(["route:cron", "more"]);
    expect(mounted.inputs().sidebarEntries).toEqual(sidebarEntries);
  });

  it("take a session that is dropped on them", async () => {
    const mounted = await mountSidebar({ rows: () => [row("mine", { label: "Release Notes" })] });
    const { get, inputs, settle, all, until } = mounted;
    const pins = get(PINS);
    await until(() => expect(all('[data-session-key="agent:main:mine"]')).not.toHaveLength(0));
    const unrelated = dataTransfer();
    unrelated.setData("text/plain", "not an entry of the sidebar");
    expect(drag(pins, "dragover", unrelated).defaultPrevented).toBe(false);
    await settle();
    expect(pins.classList).not.toContain("sidebar-rail__pins--drag-active");

    const transfer = dataTransfer();
    drag(get('[data-session-key="agent:main:mine"]'), "dragstart", transfer);
    await settle();
    expect(pins.classList).toContain("sidebar-rail__pins--drag-active");
    expect(drag(pins, "dragover", transfer).defaultPrevented).toBe(true);
    drag(pins, "drop", transfer);
    await settle();
    expect(inputs().sidebarEntries).toEqual([mine]);
    expect(railPin(mounted, mine).querySelector(".sidebar-rail__monogram")?.textContent).toBe("RN");
    expect(pins.classList).not.toContain("sidebar-rail__pins--drag-active");
  });

  it("change places by dragging and keep their elements", async () => {
    const mounted = await mountSidebar({
      inputs: { sidebarEntries: ["route:usage", "route:systems", "route:dashboards"] },
    });
    const systems = railPin(mounted, "route:systems");
    vi.spyOn(systems, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 40, 40));
    const usage = railLink(mounted, "route:usage");
    const transfer = dataTransfer();
    drag(usage, "dragstart", transfer);
    drag(systems, "dragover", transfer, 30);
    await mounted.settle();
    expect(systems.classList).toContain("sidebar-zone-entry--drop-after");
    drag(systems, "drop", transfer, 30);
    await mounted.settle();
    expect(mounted.inputs().sidebarEntries).toEqual([
      "route:systems",
      "route:usage",
      "route:dashboards",
    ]);
    expect(railLink(mounted, "route:usage")).toBe(usage);
    expect(systems.className).not.toContain("drop-after");
  });

  it.each([
    ["the right button", () => new MouseEvent("contextmenu", { bubbles: true, cancelable: true })],
    [
      "the keyboard",
      () =>
        new KeyboardEvent("keydown", {
          key: "F10",
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
    ],
  ])("open their menu with %s, which unpins them", async (_name, event) => {
    const mounted = await mountSidebar({ inputs: { sidebarEntries: ["route:usage"] } });
    railLink(mounted, "route:usage").dispatchEvent(event());
    await mounted.until(() =>
      expect(document.querySelector('.sidebar-rail-pin-menu [data-value="remove"]')).not.toBeNull(),
    );
    document.querySelector<HTMLElement>('.sidebar-rail-pin-menu [data-value="remove"]')?.click();
    await mounted.until(() => expect(mounted.inputs().sidebarEntries).toEqual([]));
  });

  it("open their menu after a long touch, which then does not follow the link", async () => {
    const mounted = await mountSidebar({ inputs: { sidebarEntries: ["route:usage"] } });
    const { host, onNavigate } = mounted;
    const link = railLink(mounted, "route:usage");
    const touch = (type: string, init: PointerEventInit = {}) =>
      link.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: "touch",
          isPrimary: true,
          clientX: 10,
          clientY: 10,
          ...init,
        }),
      );
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    onTestFinished(() => void vi.useRealTimers());
    touch("pointerdown");
    touch("pointermove", { clientX: 30 });
    vi.advanceTimersByTime(600);
    expect(host.menus.railPinMenuPosition).toBeNull();
    touch("pointerup");
    touch("pointerdown");
    vi.advanceTimersByTime(600);
    expect(host.menus.railPinMenuPosition).not.toBeNull();
    touch("pointerup");
    const finger = () => new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 });
    link.dispatchEvent(finger());
    expect(onNavigate).not.toHaveBeenCalled();
    link.dispatchEvent(finger());
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("list the other pages, where a page can be pinned", async () => {
    const mounted = await mountSidebar({ inputs: { enabledRouteIds: ["chat", "usage"] } });
    const { click, get, until } = mounted;
    const more = get("[data-rail-more]");
    await click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    const pages = () => document.querySelector('.sidebar-pages [data-sidebar-entry="route:usage"]');
    await until(() => expect(pages()).not.toBeNull());
    pages()?.parentElement?.querySelector<HTMLElement>(".sidebar-pages__pin")?.click();
    await until(() => expect(railOrder(mounted)).toEqual(["route:usage", "more"]));
    pages()?.querySelector("a")?.click();
    await until(() => expect(more.getAttribute("aria-expanded")).toBe("false"));
    expect(mounted.onNavigate).toHaveBeenLastCalledWith("usage", undefined);
  });
});

describe("the agent", () => {
  it("opens the menu of agents from its picture on the rail", async () => {
    const { click, get, until } = await mountSidebar({
      handlers: { "agents.list": () => TWO_AGENTS },
    });
    const agent = get(".sidebar-rail .sidebar-agent-card__main");
    expect(agent.getAttribute("aria-label")).toContain("Molty");
    expect(agent.getAttribute("aria-expanded")).toBe("false");
    await click(agent);
    await until(() =>
      expect(
        document.querySelector('.sidebar-agent-menu [data-value="agent:research"]'),
      ).not.toBeNull(),
    );
    expect(agent.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("the user at the end of the rail", () => {
  const original = { ...CONTROL_UI_BUILD_INFO };
  afterEach(() => {
    Object.assign(CONTROL_UI_BUILD_INFO, original);
    Reflect.deleteProperty(window, "__OPENCLAW_NATIVE_WEB_CHROME__");
    Reflect.deleteProperty(window, "__OPENCLAW_NATIVE_GATEWAYS__");
  });
  const card = ".sidebar-identity-card";
  const native = {
    gateways: [
      { id: "local", name: "Local Gateway", isPrimary: true, health: "ok" },
      { id: "remote", name: "Remote Gateway", isPrimary: false, health: "unknown" },
    ],
    currentId: "local",
  };
  function setNative(snapshot: object) {
    Object.assign(window, {
      __OPENCLAW_NATIVE_WEB_CHROME__: true,
      __OPENCLAW_NATIVE_GATEWAYS__: snapshot,
    });
  }

  it("names a build of one's own, and not an official release", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    vi.setSystemTime(new Date("2026-07-10T16:00:00.000Z"));
    const build = {
      commit: "e8cbc62f0123456789abcdef0123456789abcdef",
      commitAt: "2026-07-10T12:00:00.000Z",
      branch: "main",
      dirty: false,
    };
    Object.assign(CONTROL_UI_BUILD_INFO, build, { release: false });
    const inputs = { gatewayStatus: { kind: "connected" as const } };
    const custom = await mountSidebar({ inputs });
    expect(custom.get(card).getAttribute("aria-label")).toBe(
      "Identity and app menu for Owner: git@e8cbc62 · 4h ago, Connected",
    );
    Object.assign(CONTROL_UI_BUILD_INFO, build, { release: true });
    await custom.update({ gatewayStatus: { kind: "reconnecting" } });
    await custom.update({ gatewayStatus: { kind: "connected" } });
    expect(custom.get(card).getAttribute("aria-label")).toBe(
      "Identity and app menu for Owner: Connected",
    );
    expect(custom.all(".sidebar-identity-card__gateway")).toHaveLength(0);
  });

  it("names the gateway of a desktop application, and the next one", async () => {
    setNative(native);
    const { get, all, settle } = await mountSidebar();
    expect(get(card).getAttribute("aria-label")).toBe(
      "Identity and app menu for Owner: Local Gateway, primary",
    );
    expect(get(".sidebar-gateway-primary").textContent).toBe("primary");
    setNative({ ...native, currentId: "remote" });
    window.dispatchEvent(new CustomEvent("openclaw:native-gateways-changed"));
    await settle();
    expect(get(card).getAttribute("aria-label")).toBe(
      "Identity and app menu for Owner: Remote Gateway",
    );
    expect(all(".sidebar-gateway-primary")).toHaveLength(0);
  });

  it("shows a lost connection as a dot and by name, and leaves announcing to the shell", async () => {
    setNative(native);
    const { get, all, update } = await mountSidebar();
    await update({ connectionStatus: "suspended" });
    expect(get(card).dataset["connectionStatus"]).toBe("suspended");
    expect(get(card).getAttribute("aria-label")).toBe("Identity and app menu for Owner: Suspended");
    expect(all(".sidebar-footer-bar > [role=status]")).toHaveLength(0);

    await update({
      connected: false,
      connectionStatus: "reconnecting",
      gatewayStatus: { kind: "reconnecting" },
    });
    expect(get(".sidebar-shell__connection").textContent).toContain("Reconnecting");
    expect(get(card).dataset["connectionStatus"]).toBe("reconnecting");

    await update({
      connected: true,
      connectionStatus: null,
      gatewayStatus: { kind: "connected" },
      connectionRecovery: true,
    });
    expect(get(card).dataset["connectionStatus"]).toBe("connected");
    expect(get(card).getAttribute("aria-label")).toBe("Identity and app menu for Owner: Connected");
    expect(all(".sidebar-shell__connection")).toHaveLength(0);
    await update({ connectionRecovery: false });
    expect(get(card).getAttribute("aria-label")).toBe(
      "Identity and app menu for Owner: Local Gateway, primary, Connected",
    );
  });

  it("names a lost connection beside the rail once the sidebar is collapsed", async () => {
    const overlap = vi.fn(() => false);
    const { all, get, settle, update } = await mountSidebar({
      inputs: {
        connected: false,
        connectionStatus: "reconnecting",
        gatewayStatus: { kind: "reconnecting" },
        connectionFlagVisible: true,
        footerControlsOverlap: overlap,
      },
    });
    const flag = () => get(".sidebar-connection-flag");
    expect(all(".sidebar-connection-flag")).toHaveLength(0);
    await update({ navigationCollapsed: true, connectionFlagAllowed: true });
    expect(flag().textContent).toContain("Reconnecting");
    expect(flag().hasAttribute("data-open")).toBe(true);
    expect(get(card).hasAttribute("title")).toBe(false);

    await update({ connectionFlagVisible: false });
    expect(flag().hasAttribute("data-open")).toBe(false);
    get(".sidebar-identity-anchor").dispatchEvent(new Event("pointerenter"));
    await settle();
    expect(flag().hasAttribute("data-open")).toBe(true);
    get(".sidebar-identity-anchor").dispatchEvent(new Event("pointerleave"));
    await settle();
    expect(flag().hasAttribute("data-open")).toBe(false);

    // Controls of the page that end in the same corner stay reachable.
    overlap.mockReturnValue(true);
    get(card).focus();
    await settle();
    expect(flag().hasAttribute("data-open")).toBe(false);
    expect(get(card).getAttribute("title")).toBe("Reconnecting");
  });

  it("opens the menu of the application", async () => {
    const { click, get, until } = await mountSidebar();
    await click(card);
    await until(() =>
      expect(document.querySelector(".sidebar-identity-menu [role=menuitem]")).not.toBeNull(),
    );
    expect(get(card).getAttribute("aria-expanded")).toBe("true");
  });

  it("changes its language without a new element", async () => {
    onTestFinished(() => i18n.setLocale("en"));
    const { get, until } = await mountSidebar();
    const sessions = get(view("sessions"));
    const label = sessions.getAttribute("aria-label");
    await i18n.setLocale("de");
    await until(() => expect(sessions.getAttribute("aria-label")).not.toBe(label));
    expect(get(view("sessions"))).toBe(sessions);
  });
});

it("ignores a phone query that only asks about hovering", async () => {
  const { click, onNavigate } = await mountSidebar();
  setMedia((query) => query.includes("hover"));
  await click(view("online"));
  expect(onNavigate).toHaveBeenCalledWith("activity");
});
