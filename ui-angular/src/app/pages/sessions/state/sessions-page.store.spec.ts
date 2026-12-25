import { Component, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter, Router } from "@angular/router";
import { RouterTestingHarness } from "@angular/router/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { serializeSidebarEntry } from "@ui/app-navigation.ts";
import { describe, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { SessionsPageStore } from "./sessions-page.store";
import {
  configureSessionsPage,
  confirmDialog,
  createSessionsFixture,
  inputDialog,
  mountToasts,
  openLoadedPage,
  openPage,
  placementChoice,
  placementDialog,
  sessionRow,
  sessionsResult,
  shownKeys,
  useSessionsTestEnvironment,
  type Handler,
} from "./testing/sessions-fixture";

useSessionsTestEnvironment();

const patchReply = (row: GatewaySessionRow) => ({
  ok: true,
  path: "",
  key: row.key,
  entry: { sessionId: row.sessionId },
});

describe("list, search and paging", () => {
  it("loads the default query once and shows its rows", async () => {
    const row = sessionRow("one");
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([row]) });
    const { store } = openPage(fixture);
    expect(store.showSkeleton()).toBe(true);
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([row.key]));
    expect(fixture.calls("sessions.list")).toHaveLength(1);
    expect(fixture.calls("sessions.list")[0]).toMatchObject({ limit: 50, agentId: "main" });
    await vi.waitFor(() => expect(store.loading()).toBe(false));
    expect(store.showSkeleton()).toBe(false);
    expect(store.emptyMessage()).toBeNull();
  });

  it("reports a failed load and recovers on refresh", async () => {
    let fail = true;
    const fixture = createSessionsFixture({
      "sessions.list": () => {
        if (fail) {
          throw new Error("Roster offline");
        }
        return sessionsResult([]);
      },
    });
    const { store } = openPage(fixture);
    await vi.waitFor(() => expect(store.rosterError()).toContain("Roster offline"));
    expect(store.emptyMessage()).toBeNull();
    fail = false;
    await store.refresh();
    await vi.waitFor(() => expect(store.emptyMessage()).toBeTruthy());
    expect(store.rosterError()).toBeNull();
    expect(store.filtered()).toBe(false);
  });

  it("debounces search and ends the wait when the page closes", async () => {
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([]) });
    const { store, close } = await openLoadedPage(fixture);
    const searches = () =>
      fixture.calls("sessions.list").flatMap((params) => {
        const { search } = params as { search?: string };
        return search ? [search] : [];
      });
    vi.useFakeTimers();
    store.setSearchQuery("a");
    await vi.advanceTimersByTimeAsync(150);
    store.setSearchQuery("ab");
    await vi.advanceTimersByTimeAsync(199);
    expect(searches()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(searches()).toEqual(["ab"]);
    expect(store.filtered()).toBe(true);
    store.setSearchQuery("abc");
    close();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(searches()).toEqual(["ab"]);
  });

  it("reveals held rows before asking for the next page", async () => {
    const rows = Array.from({ length: 80 }, (_, index) => sessionRow(`row-${index}`));
    const fixture = createSessionsFixture({
      "sessions.list": ({ offset }) =>
        offset
          ? sessionsResult(rows.slice(60), { offset: 60, hasMore: false, nextOffset: null })
          : sessionsResult(rows.slice(0, 60), { hasMore: true, nextOffset: 60 }),
    });
    const { store } = await openLoadedPage(fixture);
    expect(store.list().rootKeys).toHaveLength(50);
    expect(store.list().hiddenCount).toBe(10);
    store.showMoreOnScroll();
    expect(store.list().rootKeys).toHaveLength(60);
    expect(fixture.calls("sessions.list")).toHaveLength(1);
    store.showMoreOnScroll();
    store.showMoreOnScroll();
    await vi.waitFor(() => expect(store.list().rootKeys).toHaveLength(80));
    expect(fixture.calls("sessions.list")).toHaveLength(2);
    expect(fixture.calls("sessions.list")[1]).toMatchObject({ offset: 60 });
    expect(store.hasMore()).toBe(false);
  });

  it("keeps the message query for the same viewer after a reconnect", async () => {
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([]) });
    fixture.emit({ selfUser: { id: "reader" } });
    const { store } = await openLoadedPage(fixture);
    store.setTranscriptSearchQuery("needle");
    fixture.emit({ phase: "reconnecting", client: null });
    fixture.emit({ phase: "connected", client: { ...fixture.client } as typeof fixture.client });
    expect(store.transcriptSearchQuery()).toBe("needle");
    fixture.emit({ selfUser: { id: "another" }, client: null });
    fixture.emit({ client: { ...fixture.client } as typeof fixture.client });
    expect(store.transcriptSearchQuery()).toBe("");
  });

  it("reloads after a reconnect with another client and drops the old rows", async () => {
    let rows = [sessionRow("old")];
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult(rows) });
    const { store } = await openLoadedPage(fixture);
    store.toggleSelect(rows[0]!.key);
    expect(store.selectedKeys().size).toBe(1);
    fixture.emit({ phase: "reconnecting", client: null });
    expect(store.selectedKeys().size).toBe(0);
    expect(store.connected()).toBe(false);
    expect(store.archiveDisabledReason()).toBeTruthy();
    rows = [sessionRow("new")];
    fixture.emit({ phase: "connected", client: { ...fixture.client } as typeof fixture.client });
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([rows[0]!.key]));
    expect(store.archiveDisabledReason()).toBeUndefined();
  });
});

describe("filters and URL", () => {
  it("puts status and device in the URL and the rest in the query only", async () => {
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([]) });
    const { store } = await openLoadedPage(fixture);
    store.setStatusFilter("archived");
    expect(fixture.navigate).toHaveBeenLastCalledWith("sessions", { search: "?status=archived" });
    store.updateFilters({ deviceFilter: "node:studio" });
    expect(fixture.navigate).toHaveBeenLastCalledWith("sessions", {
      search: "?status=archived&device=node%3Astudio",
    });
    store.updateFilters({ groupFilter: "Research", limit: "20" });
    expect(fixture.navigate).toHaveBeenCalledTimes(2);
    expect(store.activeFilterCount()).toBe(3);
    await vi.waitFor(() =>
      expect(fixture.calls("sessions.list").at(-1)).toMatchObject({
        environmentId: "node:studio",
        group: "Research",
        limit: 20,
      }),
    );
    store.clearFilters();
    expect(store.activeFilterCount()).toBe(0);
  });

  it("applies the opening URL to the first request and follows later ones", async () => {
    @Component({ template: "", providers: [SessionsPageStore] })
    class PageStub {
      readonly store = inject(SessionsPageStore);
    }
    const linked = "agent:writer:linked";
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([]) });
    configureSessionsPage(fixture, [provideRouter([{ path: "sessions", component: PageStub }])]);
    const harness = await RouterTestingHarness.create();
    const { store } = await harness.navigateByUrl(`/sessions?session=${linked}`, PageStub);
    await vi.waitFor(() => expect(store.refreshing()).toBe(false));
    expect(fixture.calls("sessions.list")).toHaveLength(1);
    expect(fixture.calls("sessions.list")[0]).toMatchObject({ search: linked, agentId: "writer" });
    await TestBed.inject(Router).navigateByUrl("/sessions?status=archived");
    TestBed.tick();
    expect(store.statusFilter()).toBe("archived");
    await vi.waitFor(() => expect(fixture.calls("sessions.list")).toHaveLength(2));
    expect(fixture.calls("sessions.list")[1]).not.toHaveProperty("search");
    fixture.sessions.dispose();
  });

  it("loads devices for the filter only when the page still wants them", async () => {
    const inventory = Promise.withResolvers<unknown>();
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([]),
      "environments.list": () => inventory.promise,
    });
    const { store } = await openLoadedPage(fixture);
    const loading = store.loadDevices();
    fixture.changeScope("writer");
    inventory.resolve({ environments: [{ id: "node:late", label: "Late" }] });
    await loading;
    expect(store.deviceFilterOptions().map(({ value }) => value)).toEqual([
      "",
      "gateway",
      "unassigned",
    ]);
  });
});

describe("grouping and pins", () => {
  it("loads the groups without the sidebar, once for each connection", async () => {
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([sessionRow("one")]),
      "sessions.groups.list": () => ({ groups: [{ name: "Design" }, { name: "Release" }] }),
    });
    const { store } = await openLoadedPage(fixture);
    await vi.waitFor(() =>
      expect(store.groupFilterOptions().map(({ value }) => value)).toEqual([
        "",
        "Design",
        "Release",
      ]),
    );
    await store.refresh();
    expect(fixture.calls("sessions.groups.list")).toHaveLength(1);
  });

  it("remembers the mode and offers person grouping only for several owners", async () => {
    const owner = (id: string) => ({ type: "human" as const, id, label: id, count: 1 });
    let owners = [owner("a"), owner("b")];
    const fixture = createSessionsFixture({
      "sessions.list": () =>
        sessionsResult([sessionRow("one")], { owners } as Parameters<typeof sessionsResult>[1]),
    });
    const { store } = await openLoadedPage(fixture);
    expect(store.groupBy()).toBe("date");
    store.setGroupBy("person");
    expect(store.groupBy()).toBe("person");
    expect(localStorage.getItem("openclaw:sessions:group-by")).toBe("person");
    owners = [owner("a")];
    await store.refresh();
    await vi.waitFor(() => expect(store.groupBy()).toBe("none"));
    expect(store.groupByOptions().some(({ value }) => value === "person")).toBe(false);
  });

  it("lists personal pins first and collapses them without hiding other rows", async () => {
    const rows = [sessionRow("a", { updatedAt: 3 }), sessionRow("b", { updatedAt: 1 })];
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult(rows) });
    const { store } = await openLoadedPage(fixture);
    store.setGroupBy("none");
    fixture.context.navigation.update({
      sidebarEntries: [serializeSidebarEntry({ type: "session", key: rows[1]!.key })],
    });
    expect(store.list().rootKeys).toEqual([rows[1]!.key, rows[0]!.key]);
    expect(store.groupLabel(store.list().groups[0]!)).toBeTruthy();
    store.togglePinned();
    expect(store.list().rootKeys).toEqual([rows[0]!.key]);
    expect(store.list().hiddenCount).toBe(0);
  });

  it("returns a snoozed pin to the top when its snooze ends", async () => {
    const snoozedUntil = Date.now() + 60_000;
    const rows = [
      sessionRow("a", { updatedAt: 3 }),
      sessionRow("b", { updatedAt: 1, snoozedUntil }),
    ];
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult(rows) });
    const { store } = await openLoadedPage(fixture);
    vi.useFakeTimers();
    store.setGroupBy("none");
    fixture.context.navigation.update({
      sidebarEntries: [serializeSidebarEntry({ type: "session", key: rows[1]!.key })],
    });
    TestBed.tick();
    expect(store.list().rootKeys[0]).toBe(rows[0]!.key);
    await vi.advanceTimersByTimeAsync(60_010);
    expect(store.list().rootKeys[0]).toBe(rows[1]!.key);
  });
});

describe("selection and deletion", () => {
  function deletable(rows: GatewaySessionRow[], remove: Handler = () => ({ deleted: true })) {
    const state = { rows };
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult(state.rows),
      "sessions.delete": remove,
    });
    return { fixture, state };
  }

  it("deletes only rows that kept their session identity during the prompt", async () => {
    const rows = [sessionRow("a"), sessionRow("b"), sessionRow("c")];
    const { fixture, state } = deletable(rows);
    const { store } = await openLoadedPage(fixture);
    store.startSelecting();
    store.selectKeys([rows[0]!.key, rows[1]!.key]);
    const deletion = store.deleteSelected();
    expect(store.commandPending()).toBe(true);
    const prompt = await confirmDialog();
    state.rows = [{ ...rows[0]!, sessionId: "replacement" }, rows[1]!, rows[2]!];
    await store.refresh();
    expect([...store.selectedKeys()]).toEqual([rows[1]!.key]);
    prompt.confirm();
    await deletion;
    expect(fixture.calls("sessions.delete")).toMatchObject([
      { key: rows[1]!.key, expectedSessionId: "b-id" },
    ]);
    expect(store.commandPending()).toBe(false);
    expect(store.selectedKeys().size).toBe(0);
  });

  it("does nothing when the prompt is cancelled", async () => {
    const row = sessionRow("a");
    const { fixture } = deletable([row]);
    const { store } = await openLoadedPage(fixture);
    store.toggleSelect(row.key);
    const deletion = store.deleteSelected();
    (await confirmDialog()).cancel();
    await deletion;
    expect(fixture.calls("sessions.delete")).toEqual([]);
    expect([...store.selectedKeys()]).toEqual([row.key]);
  });

  it("closes the prompt and drops the command when the agent scope changes", async () => {
    const row = sessionRow("a");
    const { fixture } = deletable([row]);
    const { store } = await openLoadedPage(fixture);
    store.toggleSelect(row.key);
    const deletion = store.deleteSelected();
    await confirmDialog();
    fixture.changeScope("writer");
    expect(store.commandPending()).toBe(false);
    await deletion;
    expect(TestBed.inject(DialogService).active()).toBeNull();
    expect(fixture.calls("sessions.delete")).toEqual([]);
    expect(store.error()).toBeNull();
  });

  it("shows a failed delete and keeps the row", async () => {
    const row = sessionRow("a");
    const { fixture } = deletable([row], () => {
      throw new Error("Deletion unavailable");
    });
    const { store } = await openLoadedPage(fixture);
    store.toggleSelect(row.key);
    const deletion = store.deleteSelected();
    (await confirmDialog()).confirm();
    await deletion;
    expect(store.errorMessage()).toContain("Deletion unavailable");
    expect(shownKeys(store)).toEqual([row.key]);
  });

  it("collects every archived page before deleting them all", async () => {
    const rows = [sessionRow("a", { archived: true }), sessionRow("b", { archived: true })];
    const fixture = createSessionsFixture({
      "sessions.list": ({ limit, offset }) =>
        limit === 1000
          ? offset
            ? sessionsResult([rows[1]!], { offset: 1, hasMore: false, nextOffset: null })
            : sessionsResult([rows[0]!], { hasMore: true, nextOffset: 1 })
          : sessionsResult([rows[0]!]),
      "sessions.delete": () => ({ deleted: true }),
      "sessions.deleteMany": () => ({ deleted: true }),
    });
    const { store } = await openLoadedPage(fixture);
    store.setStatusFilter("archived");
    await vi.waitFor(() => expect(store.archivedCount()).toBe(1));
    await vi.waitFor(() => expect(store.refreshing()).toBe(false));
    const deletion = store.deleteAllArchived();
    expect(store.preparingArchivedDelete()).toBe(true);
    const prompt = await confirmDialog();
    expect(prompt.title).toContain("2");
    expect(store.preparingArchivedDelete()).toBe(false);
    prompt.confirm();
    await deletion;
    expect(fixture.calls("sessions.delete")).toMatchObject(
      rows.map(({ key }) => ({ key, archivedOnly: true, deleteTranscript: true })),
    );
  });

  it("explains a missing permission", async () => {
    const row = sessionRow("a");
    const { fixture } = deletable([row]);
    const { store } = await openLoadedPage(fixture);
    store.toggleSelect(row.key);
    expect(store.deleteSelectedDisabledReason()).toBeUndefined();
    const { hello } = fixture.context.gateway.snapshot;
    fixture.emit({ hello: { ...hello!, auth: { role: "operator", scopes: ["operator.read"] } } });
    expect(store.groupWriteDisabledReason()).toBeTruthy();
    expect(store.archiveDisabledReason()).toBeTruthy();
  });
});

describe("archiving", () => {
  function archivable(row = sessionRow("a")) {
    let archived = false;
    const reply = vi.fn((): unknown => {
      archived = true;
      return patchReply(row);
    });
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult(archived ? [] : [row]),
      "sessions.describe": () => ({ session: { ...row, archived } }),
      "sessions.patch": reply,
    });
    return { row, fixture, reply };
  }

  it("hides the row behind Undo and restores it without a write", async () => {
    const { row, fixture } = archivable();
    const toasts = mountToasts();
    const { store } = await openLoadedPage(fixture);
    await store.archiveSession(row);
    expect(shownKeys(store)).toEqual([]);
    await toasts.undo();
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([row.key]));
    expect(fixture.calls("sessions.patch")).toEqual([]);
  });

  it("writes a held archive once even after the page closed", async () => {
    const { row, fixture } = archivable();
    const toasts = mountToasts();
    const { store, close } = await openLoadedPage(fixture);
    await store.archiveSession(row);
    close();
    await toasts.dismiss();
    await vi.waitFor(() => expect(fixture.calls("sessions.patch")).toHaveLength(1));
    expect(fixture.calls("sessions.patch")[0]).toMatchObject({
      key: row.key,
      archived: true,
      expectedSessionId: row.sessionId,
    });
  });

  it("brings the row back when the write fails", async () => {
    const { row, fixture, reply } = archivable();
    reply.mockImplementation(() => {
      throw new Error("Archive unavailable");
    });
    const toasts = mountToasts();
    const { store } = await openLoadedPage(fixture);
    await store.archiveSession(row);
    await toasts.dismiss();
    await vi.waitFor(() => expect(store.errorMessage()).toContain("Archive unavailable"));
    await vi.waitFor(() => expect(shownKeys(store)).toEqual([row.key]));
  });

  it("asks first when a run is active", async () => {
    const { row, fixture } = archivable(sessionRow("a", { hasActiveRun: true }));
    const { store } = await openLoadedPage(fixture);
    const archive = store.archiveSession(row);
    (await confirmDialog()).cancel();
    await archive;
    expect(shownKeys(store)).toEqual([row.key]);
  });

  it("leaves selection mode after archiving the selection", async () => {
    const { fixture } = archivable();
    mountToasts();
    const { store } = await openLoadedPage(fixture);
    store.startSelecting();
    store.toggleSelectAllVisible();
    await store.archiveSelected();
    expect(store.selecting()).toBe(false);
    expect(store.selectedKeys().size).toBe(0);
  });
});

describe("row menu, groups and rename", () => {
  it("shows the row's actions, toggles on its trigger and pins through preferences", async () => {
    const row = sessionRow("a", { label: "Alpha" });
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([row]) });
    const { store } = await openLoadedPage(fixture);
    const trigger = document.createElement("button");
    store.openMenu(row, { x: 1, y: 2 }, trigger);
    expect(store.menu()).toMatchObject({
      session: { label: "Alpha", pinned: false },
      archiveAllowed: true,
      deleteAllowed: true,
    });
    store.runMenuAction({ kind: "toggle-pin" });
    expect(store.menu()?.session.pinned).toBe(true);
    store.openMenu(row, { x: 1, y: 2 }, trigger);
    expect(store.menu()).toBeNull();
  });

  it("closes the menu when the row leaves the list", async () => {
    let rows = [sessionRow("a")];
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult(rows) });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(rows[0]!, { x: 1, y: 2 });
    rows = [];
    await store.refresh();
    expect(store.menu()).toBeNull();
  });

  it("finds the row's checkout when the gateway runs on this computer", async () => {
    vi.stubGlobal("webkit", { messageHandlers: { openclawGateways: { postMessage: vi.fn() } } });
    vi.stubGlobal("__OPENCLAW_NATIVE_GATEWAYS__", {
      currentId: "local",
      gateways: [{ id: "local", kind: "local" }],
    });
    const rows = ["a", "b"].map((key) =>
      sessionRow(key, { worktree: { id: key, branch: "main", repoRoot: "/repo" } }),
    );
    const reads = rows.map(() => Promise.withResolvers<unknown>());
    let read = 0;
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult(rows),
      "worktrees.list": () => reads[read++]!.promise,
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(rows[0]!, { x: 1, y: 2 });
    store.openMenu(rows[1]!, { x: 1, y: 2 });
    const worktrees = ["a", "b"].map((id) => ({ id, path: `/repo/.worktrees/${id}` }));
    reads[0]!.resolve({ worktrees });
    await reads[0]!.promise;
    await Promise.resolve();
    expect(store.menu()).toMatchObject({ row: { key: rows[1]!.key }, work: null });
    reads[1]!.resolve({ worktrees });
    await vi.waitFor(() =>
      expect(store.menu()?.work).toEqual({ worktreePath: "/repo/.worktrees/b" }),
    );
  });

  it("patches a colour and reports progress until the list is read again", async () => {
    const row = sessionRow("a");
    const patched = Promise.withResolvers<unknown>();
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.describe": () => ({ session: row }),
      "sessions.patch": () => patched.promise,
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: "set-color", color: "blue" });
    expect(store.commandPending()).toBe(true);
    patched.resolve(patchReply(row));
    await vi.waitFor(() => expect(store.commandPending()).toBe(false));
    expect(fixture.calls("sessions.patch")[0]).toMatchObject({
      key: row.key,
      color: "blue",
      expectedSessionId: row.sessionId,
    });
  });

  it("hides a session from the personal list at once and reads the list again", async () => {
    let row = sessionRow("a");
    const written = Promise.withResolvers<unknown>();
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.setInvolvement": () => written.promise,
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: "toggle-involving-me" });
    expect(fixture.calls("sessions.setInvolvement")).toEqual([
      expect.objectContaining({ key: row.key, expectedSessionId: row.sessionId, hidden: true }),
    ]);
    expect(store.menu()?.session.hiddenFromInvolvingMe).toBe(true);
    expect(store.commandPending()).toBe(true);
    const reads = fixture.calls("sessions.list").length;
    row = { ...row, hiddenFromInvolvingMe: true };
    written.resolve({ ok: true });
    await vi.waitFor(() => expect(store.commandPending()).toBe(false));
    expect(fixture.calls("sessions.list").length).toBeGreaterThan(reads);
    expect(store.menu()?.session.hiddenFromInvolvingMe).toBe(true);
  });

  it("shows a hidden session again when the gateway refuses", async () => {
    const row = sessionRow("a");
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.setInvolvement": () => {
        throw new Error("Session was replaced");
      },
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: "toggle-involving-me" });
    await vi.waitFor(() => expect(store.errorMessage()).toContain("Session was replaced"));
    expect(store.menu()?.session.hiddenFromInvolvingMe).not.toBe(true);
  });

  it("assigns an owner and shows it before the next list", async () => {
    const row = sessionRow("a");
    const actor = { type: "human" as const, id: "robin", label: "Robin" };
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.assignOwner": () => ({ ok: true, key: row.key, owner: { actor } }),
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    expect(store.menu()?.currentOwner).toBeNull();
    store.runMenuAction({ kind: "assign-owner", owner: { type: "human", id: "robin" } });
    await vi.waitFor(() => expect(store.commandPending()).toBe(false));
    expect(fixture.calls("sessions.assignOwner")).toEqual([
      { key: row.key, owner: { type: "human", id: "robin" } },
    ]);
    expect(store.menu()?.currentOwner).toEqual(actor);
  });

  it("does not assign an owner without write access", async () => {
    const row = sessionRow("a");
    const fixture = createSessionsFixture({ "sessions.list": () => sessionsResult([row]) });
    fixture.allow({ scopes: ["operator.read"] });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: "assign-owner", owner: { type: "human", id: "robin" } });
    expect(store.errorMessage()).toBeTruthy();
    expect(fixture.calls("sessions.assignOwner")).toEqual([]);
  });

  it("creates a missing group before assigning it", async () => {
    const row = sessionRow("a");
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.describe": () => ({ session: row }),
      "sessions.groups.create": ({ name }) => ({ groups: [{ name }] }),
      "sessions.groups.list": () => ({ groups: [] }),
      "sessions.patch": () => patchReply(row),
    });
    const { store } = await openLoadedPage(fixture);
    const created = store.requestNewCategory(row.key);
    const dialog = await inputDialog();
    dialog.setValue("Research");
    await dialog.submit();
    await created;
    const writes = fixture.request.mock.calls
      .map(([method]) => method)
      .filter((method) => /create|patch/u.test(method));
    expect(writes).toEqual(["sessions.groups.create", "sessions.patch"]);
    expect(fixture.calls("sessions.patch")[0]).toMatchObject({ category: "Research" });
  });

  it("keeps the rename dialog open with the gateway's reason", async () => {
    const row = sessionRow("a", { label: "Before" });
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.patch": () => {
        throw new Error("Name taken");
      },
    });
    const { store } = await openLoadedPage(fixture);
    const renamed = store.renameSession(row);
    const dialog = await inputDialog();
    expect(dialog.value()).toBe("Before");
    dialog.setValue("After");
    await dialog.submit();
    expect(dialog.error()).toContain("Name taken");
    dialog.cancel();
    await renamed;
  });

  it("opens the forked session", async () => {
    const row = sessionRow("a");
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "sessions.create": () => ({ ok: true, key: "agent:main:fork", sessionId: "fork-id" }),
    });
    const { store } = await openLoadedPage(fixture);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: "fork" });
    await vi.waitFor(() => expect(fixture.navigate).toHaveBeenCalled());
    expect(fixture.navigate.mock.calls[0]![0]).toBe("chat");
    expect(fixture.calls("sessions.create")[0]).toMatchObject({
      parentSessionKey: row.key,
      fork: true,
    });
  });
});

describe("placement", () => {
  const placement = {
    generation: 1,
    createdAtMs: 1,
    updatedAtMs: 1,
    stateChangedAtMs: 1,
    environmentId: "worker:device",
    activeOwnerEpoch: 7,
    workerBundleHash: "a".repeat(64),
    workspaceBaseManifestRef: "manifest",
    remoteWorkspaceDir: "/workspace",
  };
  const source = { generation: 1, environmentId: "worker:device", ownerEpoch: 7 };

  async function openMove(
    fields: Partial<GatewaySessionRow>,
    providers = [placementDialog],
    move: Handler = () => ({ ok: true }),
  ) {
    const row = sessionRow("a", { placement: { ...placement, state: "active" }, ...fields });
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([row]),
      "environments.list": () => ({ environments: [], profiles: [] }),
      "sessions.move": move,
    });
    const { store } = await openLoadedPage(fixture, providers);
    store.openMenu(row, { x: 1, y: 2 });
    store.runMenuAction({ kind: "move-session" });
    return { row, fixture, store };
  }

  it("says so when no destination dialog is installed", async () => {
    const { fixture, store } = await openMove({}, []);
    await vi.waitFor(() => expect(store.errorMessage()).toBeTruthy());
    expect(fixture.calls("sessions.move")).toEqual([]);
  });

  it("moves to the chosen destination and is busy only from then on", async () => {
    const moved = Promise.withResolvers<unknown>();
    const { row, fixture, store } = await openMove({}, [placementDialog], () => moved.promise);
    const choice = await placementChoice();
    expect(store.commandPending()).toBe(false);
    choice.select("gateway");
    choice.submit();
    await vi.waitFor(() => expect(fixture.calls("sessions.move")).toHaveLength(1));
    expect(store.commandPending()).toBe(true);
    expect(fixture.calls("sessions.move")[0]).toMatchObject({
      key: row.key,
      target: { kind: "gateway" },
      expected: source,
    });
    moved.resolve({ ok: true });
    await vi.waitFor(() => expect(store.commandPending()).toBe(false));
    expect(store.error()).toBeNull();
  });

  const failedMove = (retry: object = {}) => ({
    placement: { ...placement, state: "draining" as const },
    placementMove: {
      target: { kind: "device" as const, deviceId: "studio" },
      updatedAtMs: 2,
      error: "Studio went offline",
      retry: {
        expected: source,
        target: { kind: "device" as const, deviceId: "studio" },
        ...retry,
      },
    },
  });

  it("retries a failed move to the same destination without asking again", async () => {
    const { row, fixture, store } = await openMove(failedMove(), [placementDialog], () => {
      throw new Error("Studio is still offline");
    });
    expect(store.menu()?.session.placementAction).toBe("retry");
    await vi.waitFor(() => expect(store.errorMessage()).toContain("Studio is still offline"));
    expect(fixture.calls("sessions.move")).toEqual([
      expect.objectContaining({
        key: row.key,
        expected: source,
        target: { kind: "device", deviceId: "studio" },
      }),
    ]);
    expect(fixture.calls("sessions.move")[0]).not.toHaveProperty("abandonSource");
    expect(fixture.calls("environments.list")).toEqual([]);
  });

  it.each([
    {
      name: "a retry that gives up the source",
      fields: failedMove({ target: { kind: "gateway" }, abandonSource: true }),
    },
    {
      name: "leaving an offline device",
      fields: {
        placement: {
          ...placement,
          state: "active" as const,
          runner: { kind: "device" as const, deviceId: "laptop", status: "offline" as const },
        },
      },
    },
  ])("asks before $name", async ({ fields }) => {
    const { fixture, store } = await openMove(fields);
    const prompt = await confirmDialog();
    expect(prompt.danger).toBe(true);
    expect(fixture.calls("sessions.move")).toEqual([]);
    prompt.cancel();
    await Promise.resolve();
    expect(fixture.calls("sessions.move")).toEqual([]);
    store.runMenuAction({ kind: "move-session" });
    (await confirmDialog()).confirm();
    await vi.waitFor(() => expect(fixture.calls("sessions.move")).toHaveLength(1));
    expect(fixture.calls("sessions.move")[0]).toMatchObject({
      expected: source,
      target: { kind: "gateway" },
      abandonSource: true,
    });
  });
});

describe("transcript search", () => {
  it("publishes results and forgets a search the user replaced", async () => {
    const first = Promise.withResolvers<unknown>();
    const fixture = createSessionsFixture({
      "sessions.list": () => sessionsResult([sessionRow("a")]),
      "sessions.search": () => first.promise,
    });
    const { store } = await openLoadedPage(fixture);
    expect(store.transcriptSearch().status).toBe("idle");
    store.setTranscriptSearchQuery("needle");
    const search = store.runTranscriptSearch();
    expect(store.transcriptSearch().status).toBe("pending");
    store.setTranscriptSearchQuery("other");
    first.resolve({ results: [] });
    await search;
    expect(store.transcriptSearch()).toEqual({ status: "idle", value: null });
  });
});
