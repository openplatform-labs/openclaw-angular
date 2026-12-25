import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import {
  setStoredSessionCatalogHidden,
  SIDEBAR_SESSION_PAGE_SIZE,
} from "@ui/components/app-sidebar-session-types.ts";
import { registerSidebarContext } from "./substitutes/sidebar-context-state";
import { SidebarSessionsRegistry } from "./sidebar-sessions-registry";
import { page, row, startSidebar } from "./testing/sidebar-fixture";
import { catalog, catalogSession } from "../catalogs/testing/catalog-fixture";

const labels = (rows: readonly { label: string }[]) => rows.map(({ label }) => label);

it("shows the sessions of the selected agent and follows what the Gateway changes", async () => {
  let rows: GatewaySessionRow[] = [
    row("old", { updatedAt: 1_000 }),
    row("new", { updatedAt: 2_000 }),
  ];
  const { emit, sidebar } = await startSidebar({ rows: () => rows });
  expect(labels(sidebar.list().rows)).toEqual(["new", "old"]);
  expect(sidebar.list()).toMatchObject({ empty: false, error: null, loading: false });

  const changed = row("old", {
    updatedAt: 3_000,
    unread: true,
    hasActiveRun: true,
    status: "running",
  });
  rows = [changed, rows[1]!];
  await emit("sessions.changed", {
    sessionKey: changed.key,
    agentId: "main",
    reason: "patch",
    ts: Date.now(),
    session: changed,
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(sidebar.list().rows.find(({ label }) => label === "old")).toMatchObject({
      unread: true,
      hasActiveRun: true,
    });
  });

  rows = [changed];
  await emit("sessions.changed", {
    sessionKey: "agent:main:new",
    sessionId: "new-id",
    agentId: "main",
    reason: "delete",
    ts: Date.now(),
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(labels(sidebar.list().rows)).toEqual(["old"]);
  });
});

it("says when the list is empty and when it failed", async () => {
  let fails = false;
  const { context, settle, sidebar } = await startSidebar({
    handlers: {
      "sessions.list": () => {
        if (fails) {
          throw new Error("No list today");
        }
        return page([]);
      },
    },
  });
  expect(sidebar.list()).toMatchObject({ empty: true, error: null, rows: [] });
  fails = true;
  await context.sessions.refresh({ force: true }).catch(() => undefined);
  await settle();
  expect(sidebar.list().error).toContain("No list today");
});

it("holds the list while navigation is hidden and shows the present state afterwards", async () => {
  let rows = [row("a")];
  const { context, inputs, settle, sidebar } = await startSidebar({ rows: () => rows });
  inputs.update((value) => ({ ...value, navigationVisible: false }));
  await settle();
  const shown = sidebar.list();
  rows = [row("a"), row("b")];
  await context.sessions.refresh({ force: true });
  await settle();
  expect(sidebar.owner.sessionData.sessionsResult?.sessions).toHaveLength(2);
  expect(sidebar.list()).toBe(shown);
  expect(labels(shown.rows)).toEqual(["a"]);
  inputs.update((value) => ({ ...value, navigationVisible: true }));
  await settle();
  expect(labels(sidebar.list().rows).toSorted()).toEqual(["a", "b"]);
});

it("changes only the rows that a navigation leaves and enters", async () => {
  const { inputs, settle, sidebar } = await startSidebar({
    rows: () => [row("a"), row("b"), row("c")],
    inputs: { sessionKey: "agent:main:a" },
    url: "/chat/main/a",
  });
  const flags = TestBed.runInInjectionContext(() =>
    ["a", "b", "c"].map((key) => sidebar.rowRoute(() => `agent:main:${key}`)),
  );
  expect(flags.map((read) => read()?.active ?? false)).toEqual([true, false, false]);
  const before = flags.map((read) => read());
  inputs.update((value) => ({ ...value, sessionKey: "agent:main:b" }));
  await settle();
  expect(flags.map((read) => read()?.active ?? false)).toEqual([false, true, false]);
  expect(flags[2]?.()).toBe(before[2]);
});

it("prepares nothing for a change of a session that is not on screen", async () => {
  let rows = Array.from({ length: SIDEBAR_SESSION_PAGE_SIZE + 3 }, (_, index) =>
    row(`s${index}`, { updatedAt: 100_000 - index }),
  );
  const { context, settle, sidebar } = await startSidebar({ rows: () => rows });
  const prepare = vi.spyOn(sidebar.owner, "prepareRender");
  const last = rows.length - 1;
  rows = rows.map((entry, index) => (index === last ? { ...entry, label: "renamed" } : entry));
  await context.sessions.refresh({ force: true });
  await settle();
  expect(context.sessions.state.result?.sessions[last]?.label).toBe("renamed");
  expect(prepare).not.toHaveBeenCalled();
  sidebar.owner.setVisibleSessionLimit("ungrouped", rows.length);
  await settle();
  expect(sidebar.list().sections[0]?.rows.at(-1)?.label).toBe("renamed");
});

it("marks the session that waits for an approval", async () => {
  const { emit, sidebar } = await startSidebar({ rows: () => [row("a"), row("b")] });
  const kinds = () =>
    Object.fromEntries(sidebar.list().rows.map(({ attention, label }) => [label, attention.kind]));
  expect(kinds()).toEqual({ a: "none", b: "none" });
  await emit("exec.approval.requested", {
    id: "approval-1",
    request: { command: "ls", sessionKey: "agent:main:b", agentId: "main" },
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 60_000,
  });
  expect(kinds()).toEqual({ a: "none", b: "approval" });
});

it("loads the list again after a reconnect", async () => {
  let rows = [row("before")];
  const { context, inputs, settle, sidebar, socket } = await startSidebar({ rows: () => rows });
  expect(labels(sidebar.list().rows)).toEqual(["before"]);
  rows = [row("before"), row("after")];
  socket.current().close(1006, "lost");
  await vi.waitFor(() => expect(context.gateway.snapshot.phase).not.toBe("connected"));
  inputs.update((value) => ({ ...value, connected: false }));
  await settle();
  expect(labels(sidebar.list().rows)).toEqual(["before"]);
  await vi.waitFor(() => expect(context.gateway.snapshot.phase).toBe("connected"), 10_000);
  inputs.update((value) => ({ ...value, connected: true }));
  await vi.waitFor(() => {
    TestBed.tick();
    expect(labels(sidebar.list().rows).toSorted()).toEqual(["after", "before"]);
  }, 5_000);
}, 20_000);

it("ends the display of an accepted new session once the list has it", async () => {
  let rows = [row("a")];
  const { context, settle } = await startSidebar({ rows: () => rows });
  const sessionKey = "agent:main:created";
  context.gateway.setSessionKey(sessionKey);
  // SAFETY: the sidebar reads only the key of the accepted session and whether it may show.
  context.chatSubmissions.acceptCreate({
    creation: { sessionKey },
    canDisplay: () => true,
  } as Parameters<typeof context.chatSubmissions.acceptCreate>[0]);
  await settle();
  expect(context.chatSubmissions.readAcceptedCreate()?.creation.sessionKey).toBe(sessionKey);
  rows = [row("a"), row("created")];
  await context.sessions.refresh({ force: true });
  await settle();
  expect(context.chatSubmissions.readAcceptedCreate()).toBeUndefined();
});

it("shows the sessions of a catalog, and hides a catalog that the user hid", async () => {
  const { sidebar, settle, socket } = await startSidebar({
    rows: () => [row("a")],
    handlers: {
      "sessions.catalog.list": () => ({
        catalogs: [catalog([catalogSession("thread-1"), catalogSession("thread-2")])],
      }),
    },
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(sidebar.catalogs()).toHaveLength(1);
  });
  await settle();
  expect(socket.calls("sessions.catalog.list").length).toBeGreaterThan(0);
  expect(sidebar.catalogs()[0]).toMatchObject({ label: "Codex", collapsed: false });
  expect(sidebar.catalogStatus()).toMatchObject({ error: null, rowsFailed: false });
  const { owner } = sidebar;
  owner.sessionOrganizer.toggleSection("catalog:codex");
  await settle();
  expect(sidebar.catalogs()[0]?.collapsed).toBe(true);
  setStoredSessionCatalogHidden("codex", true);
  await settle();
  expect(sidebar.catalogs()).toEqual([]);
});

it("follows a session that only its catalog shows, until that is collapsed", async () => {
  const listed = row("a");
  let linked = row("linked", { label: "before", updatedAt: 1 });
  const { context, settle, sidebar } = await startSidebar({
    rows: () => [listed, linked],
    handlers: {
      "sessions.catalog.list": () => ({
        catalogs: [
          catalog([catalogSession("thread-1", { sessionKey: linked.key }), catalogSession("two")]),
        ],
      }),
    },
  });
  const { owner } = sidebar;
  const shown = () => sidebar.catalogs()[0]?.hosts[0]?.ungrouped.rows[0]?.session?.label;
  await vi.waitFor(() => {
    TestBed.tick();
    expect(shown()).toBe("before");
  });
  await settle();
  expect(labels(sidebar.list().rows)).toEqual(["a"]);
  linked = { ...linked, label: "after" };
  await context.sessions.refresh({ force: true });
  await settle();
  expect(shown()).toBe("after");

  const mounted = () =>
    owner.sessionProjection.mountedCatalogRows(owner.catalogSessionRows()).map((at) => at?.key);
  expect(mounted()).toEqual([linked.key, undefined]);
  owner.sessionOrganizer.toggleSection("catalog:codex");
  await settle();
  expect(mounted()).toEqual([]);
});

it("follows the activity of running sessions only while one runs", async () => {
  let rows = [row("a", { hasActiveRun: true, status: "running" })];
  const { context, sidebar, settle } = await startSidebar({ rows: () => rows });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(sidebar.narration()).not.toBeNull();
  });
  rows = [row("a", { status: "done" })];
  await context.sessions.refresh({ force: true });
  await settle();
  expect(sidebar.narration()).toBeNull();
});

it("shows the sidebar that the open page registers", async () => {
  const { context, settle, sidebar } = await startSidebar({ rows: () => [row("a")] });
  const data = signal<unknown>("first");
  class SystemsSidebar {}
  const release = registerSidebarContext("systems", {
    data,
    loaderPending: () => false,
    view: SystemsSidebar,
  });
  await settle();
  expect(sidebar.contextual()).toBeUndefined();
  await context.navigate("systems");
  await settle();
  expect(sidebar.contextual()).toMatchObject({
    key: "systems",
    data: "first",
    view: SystemsSidebar,
  });
  data.set("second");
  expect(sidebar.contextual()).toMatchObject({ data: "second" });
  release();
  expect(sidebar.contextual()).toBeUndefined();
});

it("stops with its component", async () => {
  const harness = await startSidebar({ rows: () => [row("a")] });
  const { context, destroy, emit, settle, sidebar, socket } = harness;
  const registry = TestBed.inject(SidebarSessionsRegistry);
  expect(registry.owner()).toBe(sidebar.owner);
  expect(sidebar.owner.isConnected).toBe(true);
  destroy();
  expect(registry.owner()).toBeNull();
  expect(sidebar.owner.isConnected).toBe(false);
  const render = vi.spyOn(sidebar.owner, "prepareRender");
  const { length } = socket.requests;
  context.gateway.setSessionKey("agent:main:other");
  await emit("sessions.changed", { sessionKey: "agent:main:a", reason: "patch", ts: Date.now() });
  await settle();
  expect(render).not.toHaveBeenCalled();
  expect(socket.requests.slice(length).map(({ method }) => method)).not.toContain(
    "sessions.catalog.list",
  );
});
