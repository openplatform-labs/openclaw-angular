import { TestBed } from "@angular/core/testing";
import { CatalogMenuState } from "../catalogs/catalog-menu-state";
import type { SidebarMenusPort } from "./sidebar-menus-port";
import { page, row, startSidebar } from "./testing/sidebar-fixture";

const labels = (rows: readonly { label: string }[]) => rows.map(({ label }) => label);

function withParent(extra: Parameters<typeof row>[1] = {}) {
  const parent = row("parent", { childSessions: ["agent:main:child"], ...extra });
  const child = row("child", { spawnedBy: parent.key, hasActiveRun: true, status: "running" });
  return {
    "sessions.list": (params: unknown) =>
      // SAFETY: the client sends the list options.
      (params as { spawnedBy?: string }).spawnedBy === parent.key ? page([child]) : page([parent]),
    "sessions.describe": (params: unknown) => ({
      // SAFETY: the client sends the key of the session.
      session: (params as { key: string }).key === child.key ? child : parent,
    }),
  };
}

it("loads the children of a session when it is opened", async () => {
  const { settle, sidebar, socket } = await startSidebar({ handlers: withParent() });
  const parent = () => {
    const [first] = sidebar.list().rows;
    if (!first) {
      throw new Error("The list is empty.");
    }
    return first;
  };
  const childRequests = () =>
    socket
      .calls("sessions.list")
      .filter(({ params }) => (params as { spawnedBy?: string }).spawnedBy !== undefined);
  expect(parent()).toMatchObject({ childSessionKeys: ["agent:main:child"], children: [] });
  expect(childRequests()).toEqual([]);
  sidebar.owner.toggleSessionChildren(parent());
  await vi.waitFor(() => {
    TestBed.tick();
    expect(labels(parent().children)).toEqual(["child"]);
  });
  await settle();
  expect(childRequests()).toHaveLength(1);
  expect(parent()).toMatchObject({ runningChildCount: 1, hasRunningDescendant: true });
  expect(sidebar.owner.isSessionChildrenExpanded(parent())).toBe(true);
  sidebar.owner.toggleSessionChildren(parent());
  await settle();
  expect(sidebar.owner.isSessionChildrenExpanded(parent())).toBe(false);
});

it("opens the section of the selected child session once", async () => {
  const { settle, sidebar } = await startSidebar({
    handlers: withParent({ category: "Work" }),
    inputs: { sessionKey: "agent:main:child" },
    url: "/chat/main/child",
    before: () =>
      localStorage.setItem(
        "openclaw:sidebar:sessions:collapsed-sections",
        JSON.stringify(["category:Work"]),
      ),
  });
  const collapsed = () => sidebar.owner.collapsedSessionSections.has("category:Work");
  await vi.waitFor(() => {
    TestBed.tick();
    expect(collapsed()).toBe(false);
  });
  sidebar.owner.toggleSection("category:Work");
  await settle();
  expect(collapsed()).toBe(true);
});

it("shows the sidebar of the last visit until the live one is ready and nobody points at it", async () => {
  let rows = [row("a"), row("b")];
  const { context, element, settle, sidebar } = await startSidebar({ rows: () => rows });
  const { owner } = sidebar;
  const model = owner.captureSidebarSnapshot();
  if (!model) {
    throw new Error("The sidebar has no snapshot.");
  }
  rows = [row("c")];
  await context.sessions.refresh({ force: true });
  await settle();
  expect(labels(sidebar.list().rows)).toEqual(["c"]);

  owner.restoreSidebarSnapshot(model);
  element.dispatchEvent(new PointerEvent("pointerdown", { isPrimary: true, pointerId: 1 }));
  owner.invalidate();
  await settle();
  expect(sidebar.snapshot()).toMatchObject({ cached: true, pending: false });
  expect(labels(sidebar.list().rows).toSorted()).toEqual(["a", "b"]);

  document.dispatchEvent(new PointerEvent("pointerup", { isPrimary: true, pointerId: 1 }));
  await settle();
  expect(sidebar.snapshot().cached).toBe(false);
  expect(labels(sidebar.list().rows)).toEqual(["c"]);
});

it("shows the view of the open page, not the one that the last visit saved", async () => {
  const { sidebar } = await startSidebar({ rows: () => [row("a")] });
  const { owner } = sidebar;
  const model = owner.captureSidebarSnapshot();
  expect(model?.navigationView).toBe("sessions");
  owner.restoreSidebarSnapshot({ ...model!, navigationView: "online" });
  expect(owner.navigationView).toBe("sessions");
});

it("lists the sessions of all agents in roster mode, each with its own page", async () => {
  const agents = ["main", "work"];
  const { settle, sidebar } = await startSidebar({
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: agents.map((id) => ({ id, name: id })),
      }),
      "sessions.list": () =>
        page(
          agents.flatMap((id) =>
            Array.from({ length: 20 }, (_, index) =>
              row(`${id}-${index}`, {
                key: `agent:${id}:s${index}`,
                updatedAt: 100_000 - index,
              }),
            ),
          ),
        ),
    },
    inputs: { sidebarAgentsMode: "roster" },
  });
  const { owner } = sidebar;
  await vi.waitFor(() => {
    TestBed.tick();
    expect(new Set(sidebar.list().rows.map(({ agentId }) => agentId))).toEqual(new Set(agents));
  });
  expect(owner.effectiveSessionsGrouping()).toBe("none");
  const initial = owner.visibleSessionLimit("agent:work");
  owner.setVisibleSessionLimit("agent:work", initial + 5);
  await settle();
  expect(owner.visibleSessionLimit("agent:work")).toBe(initial + 5);
  expect(owner.visibleSessionLimit("agent:main")).toBe(initial);
  expect(owner.sessionData.visibleSessionLimits.size).toBe(0);
  expect(owner.narrationEnabled()).toBe(false);
});

it("asks for no page after its request was retired", async () => {
  const { context, destroy, settle, sidebar, socket } = await startSidebar({
    handlers: {
      "sessions.list": () => page([row("a")], { totalCount: 2, hasMore: true, nextOffset: 1 }),
    },
  });
  await context.sessions.refresh({ force: true });
  await settle();
  const before = socket.calls("sessions.list").length;
  const running = sidebar.owner.loadMoreSidebarSessions();
  sidebar.owner.sessionsShowCron = !sidebar.owner.sessionsShowCron;
  await running;
  expect(socket.calls("sessions.list")).toHaveLength(before);
  destroy();
  await sidebar.owner.loadMoreSidebarSessions();
  expect(socket.calls("sessions.list")).toHaveLength(before);
});

it("opens the menu of a session at its button and closes it on the second click", async () => {
  let open: { session: { key: string } } | null = null;
  const menus: SidebarMenusPort = {
    agentMenuPosition: null,
    sessionSortMenuPosition: null,
    get sessionMenu() {
      return open;
    },
    catalogMenu: new CatalogMenuState(),
    openSessionMenu: vi.fn((session) => {
      open = { session };
    }),
    closeSessionMenu: vi.fn(() => {
      open = null;
    }),
    closeAgentMenu: vi.fn(),
    closePositionedMenu: vi.fn(),
    dismissTransientMenus: vi.fn(() => false),
    connect: vi.fn(),
    disconnect: vi.fn(),
  };
  const { destroy, sidebar } = await startSidebar({
    rows: () => [row("a")],
    owner: { menus },
  });
  expect(menus.connect).toHaveBeenCalledOnce();
  const [session] = sidebar.list().rows;
  if (!session) {
    throw new Error("The list is empty.");
  }
  const button = document.createElement("button");
  sidebar.owner.toggleSessionMenu(session, button);
  expect(menus.openSessionMenu).toHaveBeenCalledExactlyOnceWith(session, 0, 4, button);
  sidebar.owner.toggleSessionMenu(session, button);
  expect(menus.closeSessionMenu).toHaveBeenCalledOnce();
  const dismissPersonCard = vi.spyOn(sidebar.people, "dismiss").mockReturnValueOnce(true);
  expect(sidebar.owner.dismissTransientMenus()).toBe(true);
  destroy();
  expect(menus.disconnect).toHaveBeenCalledOnce();
  expect(dismissPersonCard).toHaveBeenCalled();
});
