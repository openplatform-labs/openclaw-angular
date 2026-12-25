import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { ToastService } from "../../../core/toasts/toast.service";
import { row } from "../session-data/testing/sidebar-fixture";
import {
  mountSidebar,
  railLink,
  railOrder,
  railPin,
  TWO_AGENTS,
} from "./testing/sidebar-frame-fixture";

const asksFor = (params: unknown, key: string) =>
  typeof params === "object" && params !== null && "key" in params && params.key === key;

describe("a pinned session that no list has loaded", () => {
  const key = "agent:other:unloaded";
  const entry = `session-rail:${key}`;

  it("is described once, and then shown with its title, icon and address", async () => {
    const found = Promise.withResolvers<unknown>();
    const describeSession = vi.fn((_params: unknown) => found.promise);
    const asked = () => describeSession.mock.calls.filter(([params]) => asksFor(params, key));
    const mounted = await mountSidebar({
      handlers: { "sessions.describe": describeSession },
      inputs: { sidebarEntries: [entry] },
    });
    expect(railOrder(mounted)).toEqual(["more"]);
    await mounted.until(() => expect(asked()).toHaveLength(1));
    found.resolve({ session: { ...row("x"), key, label: "Release notes", icon: "📝" } });
    await mounted.until(() => expect(railOrder(mounted)).toEqual(["more", entry]));
    const link = railLink(mounted, entry);
    expect(link.getAttribute("aria-label")).toBe("Release notes");
    expect(link.querySelector(".session-glyph__emoji")?.textContent).toBe("📝");
    expect(link.getAttribute("href")).toContain("unloaded");
    expect(mounted.onNavigate).not.toHaveBeenCalled();
    await mounted.click(link);
    expect(mounted.onNavigate).toHaveBeenCalledOnce();
    expect(asked()).toHaveLength(1);
  });

  it.each([
    ["is gone", () => ({ session: null })],
    [
      "cannot be read",
      () => {
        throw new Error("No access");
      },
    ],
  ])("stays hidden and stays pinned when it %s", async (_name, answer) => {
    const answered = Promise.withResolvers<void>();
    const describeSession = vi.fn((_params: unknown) => answered.promise.then(answer));
    const asked = () => describeSession.mock.calls.filter(([params]) => asksFor(params, key));
    const sidebarEntries = [entry, "route:usage", "plugin:missing/navigation"];
    const mounted = await mountSidebar({
      handlers: { "sessions.describe": describeSession },
      inputs: { sidebarEntries },
    });
    const { entries } = TestBed.inject(ToastService);
    await mounted.until(() => expect(asked()).toHaveLength(1));
    answered.resolve();
    await mounted.settle();
    expect(railOrder(mounted)).toEqual(["route:usage", "more"]);
    expect(mounted.inputs().sidebarEntries).toEqual(sidebarEntries);
    expect(asked()).toHaveLength(1);
    expect(entries()).toHaveLength(0);
  });
});

it("opens a pinned dashboard on its saved side instead of the chat", async () => {
  const entry = "session-rail:agent:main:mine";
  const mounted = await mountSidebar({
    rows: () => [row("mine", { boardFace: "dashboard" })],
    inputs: { sidebarEntries: [entry] },
  });
  await mounted.until(() => expect(railOrder(mounted)).toContain(entry));
  await mounted.click(railLink(mounted, entry));
  expect(mounted.onNavigate).toHaveBeenCalledWith(
    "dashboard",
    expect.objectContaining({ pathname: expect.stringContaining("dashboard") }),
  );
});

it("leads to the activity of a person who is not online, and follows the name", async () => {
  const entry = "person:other";
  const mounted = await mountSidebar({ inputs: { sidebarEntries: [entry] } });
  const link = railLink(mounted, entry);
  const pin = railPin(mounted, entry);
  expect(link.getAttribute("aria-label")).toBe("Owner");
  let version = 0;
  const seen = (name: string) =>
    mounted.socket.current().emit("presence", {
      reset: true,
      version: (version += 1),
      keys: ["other"],
      presence: [
        {
          ts: Date.now(),
          user: { id: "other", name, identity: { type: "profile", id: "other" } },
        },
      ],
    });
  seen("Other");
  await mounted.until(() => expect(link.getAttribute("aria-label")).toBe("Other"));
  seen("New Name");
  await mounted.until(() => expect(link.getAttribute("aria-label")).toBe("New Name"));
  expect(railPin(mounted, entry)).toBe(pin);
  expect(railLink(mounted, entry)).toBe(link);
  mounted.socket.current().emit("presence", { reset: true, version: 3, keys: [], presence: [] });
  await mounted.settle();
  await mounted.click(link);
  expect(mounted.onNavigate).toHaveBeenLastCalledWith(
    "activity",
    expect.objectContaining({ pathname: expect.stringContaining("activity") }),
  );
});

describe("the pages of a plugin", () => {
  const section = "plugin:workboard/workboard";
  const first = "plugin:workboard/board-b1";
  const second = "plugin:workboard/board-b2";

  it.each([
    ["path", [], []],
    ["path", [first], [first]],
    ["path", [section], [section]],
    ["path", [section, first], [first]],
    ["path", [second], []],
    ["query", [section], [section]],
    ["query", [section, first], [first]],
  ])("mark one entry of the rail (%s, pins %j)", async (address, sidebarEntries, marked) => {
    const board = (id: string) =>
      address === "query" ? `/workboard?board=${id}` : `/workboard/${id}`;
    const mounted = await mountSidebar({
      url: address === "query" ? "/workboard?board=b1&filter=mine" : "/workboard/b1",
    });
    const host = {
      navigation: {
        pageHref: ({ params }: { params?: Record<string, string> }) =>
          params?.["board"] ? board(params["board"]) : "/workboard",
      },
    };
    const item = (id: string, boardId?: string) => ({
      key: `workboard/${id}`,
      pluginId: "workboard",
      signal: new AbortController().signal,
      host,
      value: {
        id,
        label: id,
        page: { id: "workboard", ...(boardId ? { params: { board: boardId } } : {}) },
        ...(boardId ? { parent: "workboard" } : {}),
      },
    });
    const entries = [item("workboard"), item("board-b1", "b1"), item("board-b2", "b2")];
    Object.assign(mounted.context.plugins, {
      registrations: (kind: string) => (kind === "navigation" ? entries : []),
    });
    await mounted.update({
      activeRouteId: "workboard",
      activePluginTabId: "workboard/workboard",
      sidebarEntries,
    });
    mounted.host.owner.invalidate();
    await mounted.until(() => {
      expect(railOrder(mounted)).toEqual(["more", ...sidebarEntries]);
      expect(mounted.get("[data-rail-more]").classList.contains("nav-item--active")).toBe(
        marked.length === 0,
      );
    });
    expect(
      mounted
        .all(".sidebar-rail [data-sidebar-entry]")
        .filter((pin) => pin.querySelector('a[aria-current="page"]'))
        .map(({ dataset }) => dataset["sidebarEntry"]),
    ).toEqual(marked);
  });
});

it.each(["chip", "roster"] as const)(
  "names the agent that is being created, without selecting it (%s)",
  async (sidebarAgentsMode) => {
    const chip = sidebarAgentsMode === "chip";
    const mounted = await mountSidebar({
      handlers: { "agents.list": () => TWO_AGENTS },
      inputs: { sidebarAgentsMode },
    });
    const { context, host, update, get, click, until, all: every } = mounted;
    const selected = context.agentSelection.state.selectedId;
    const { sessionKey } = context.gateway.snapshot;
    context.agents.state.pendingAgent = { id: "bot-pending", name: "New agent" };
    const created = "agent:bot-pending:main";
    const release = context.chatSubmissions.beginCreate({
      creation: { sessionKey: created, admitted: false },
      message: null,
      canDisplay: () => true,
    });
    await update({ sessionKey: created });
    const name = () => get(".sidebar-agent-card__name").textContent;
    await until(() => expect(name()).toContain(chip ? "New agent" : "OpenClaw"));
    await click(chip ? ".sidebar-agent-card__main" : ".sidebar-workspace-header__main");
    const option = (value: string) =>
      document.querySelector(`[data-value="${value}"]`)?.getAttribute("aria-current") ?? null;
    await until(() =>
      expect(document.querySelector('[data-value^="agent:"]')?.getAttribute("data-value")).toBe(
        "agent:bot-pending",
      ),
    );
    expect(option("agent:bot-pending")).toBe(chip ? "true" : null);
    expect(option("agent:main")).not.toBe("true");
    expect(option("scope:all")).toBe(chip ? null : "true");
    expect(host.owner.activeChipAgent().agents.map(({ id }) => id)).toEqual(["main", "research"]);
    expect(context.agentSelection.state.selectedId).toBe(selected);
    expect(context.gateway.snapshot.sessionKey).toBe(sessionKey);

    host.menus.closeAgentMenu();
    release();
    await update({ sessionKey: "agent:main:main" });
    expect(host.owner.activeChipAgent().activeId).toBe("main");
    expect(
      every(".sidebar-agent-card__name")
        .map((e) => e.textContent)
        .join(),
    ).not.toContain("New agent");
  },
);
