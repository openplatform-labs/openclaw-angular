import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { writeSessionDragData } from "@ui/lib/sessions/drag.ts";
import { serializeSidebarEntry } from "@ui/sidebar-entries.ts";
import { createDataTransferStub } from "@ui/test-helpers/drag-data.ts";
import { page, row, startSidebar } from "./testing/sidebar-fixture";

const GROUPS = {
  "sessions.groups.list": () => ({
    groups: [{ name: "Work" }, { name: "Home" }],
    sectionOrder: ["category:Work", "category:Home", "ungrouped"],
  }),
};

const grouped = () => [
  row("w1", { category: "Work", updatedAt: 5_000 }),
  row("w2", { category: "Work", updatedAt: 4_000 }),
  row("h1", { category: "Home", updatedAt: 3_000 }),
  row("loose", { updatedAt: 2_000 }),
];

it("groups sessions and keeps a section collapsed", async () => {
  const { sections, settle, sidebar } = await startSidebar({ handlers: GROUPS, rows: grouped });
  expect(sections()).toEqual({
    "category:Work": ["w1", "w2"],
    "category:Home": ["h1"],
    ungrouped: ["loose"],
  });
  const { owner } = sidebar;
  const collapsed = sidebar.select((source) =>
    source.collapsedSessionSections.has("category:Work"),
  );
  expect(collapsed()).toBe(false);
  owner.toggleSection("category:Work");
  await settle();
  expect(collapsed()).toBe(true);

  owner.releaseSidebarSnapshot();
  owner.sessionsGrouping = "none";
  owner.invalidate();
  await settle();
  expect(sections()).toEqual({ ungrouped: ["w1", "w2", "h1", "loose"] });
});

it("shows more of a section, then asks the Gateway for the next page", async () => {
  const loaded = 25;
  const all = Array.from({ length: 40 }, (_, index) =>
    row(`s${index}`, { updatedAt: 100_000 - index }),
  );
  const list = vi.fn((params: unknown) => {
    // SAFETY: the client sends the list options.
    const { offset = 0, limit = loaded } = params as { offset?: number; limit?: number };
    const sessions = all.slice(offset, offset + Math.min(limit, loaded));
    const next = offset + sessions.length;
    return page(sessions, {
      totalCount: all.length,
      hasMore: next < all.length,
      nextOffset: next < all.length ? next : null,
    });
  });
  const { sections, settle, sidebar } = await startSidebar({ handlers: { "sessions.list": list } });
  const { owner } = sidebar;
  const shown = () => sections()["ungrouped"]?.length ?? 0;
  const initial = shown();
  expect(initial).toBe(owner.visibleSessionLimit("ungrouped"));
  expect(initial).toBeLessThan(loaded);

  owner.setVisibleSessionLimit("ungrouped", loaded);
  await settle();
  expect(shown()).toBe(loaded);
  owner.resetVisibleSessionLimit("ungrouped");
  await settle();
  expect(shown()).toBe(initial);

  owner.setVisibleSessionLimit("ungrouped", 50);
  await settle();
  await owner.loadMoreSidebarSessions();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(shown()).toBe(all.length);
  });
});

it("selects several rows with the keyboard modifiers and clears them outside the sidebar", async () => {
  const onNavigate = vi.fn();
  const { settle, sidebar } = await startSidebar({
    rows: () => [
      row("a", { updatedAt: 3_000 }),
      row("b", { updatedAt: 2_000 }),
      row("c", { updatedAt: 1_000 }),
    ],
    inputs: { onNavigate },
  });
  const { owner } = sidebar;
  const selected = sidebar.select((source) => [...source.selectedSessionKeys].toSorted());
  const click = (label: string, init: MouseEventInit) => {
    const session = sidebar.list().rows.find((candidate) => candidate.label === label);
    if (!session) {
      throw new Error(`No row ${label}`);
    }
    owner.handleSessionRowClick(new MouseEvent("click", { cancelable: true, ...init }), session);
  };
  click("a", { altKey: true });
  click("c", { shiftKey: true });
  await settle();
  expect(selected()).toEqual(["agent:main:a", "agent:main:b", "agent:main:c"]);
  expect(onNavigate).not.toHaveBeenCalled();

  document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await settle();
  expect(selected()).toEqual([]);

  click("b", {});
  expect(onNavigate).toHaveBeenCalledExactlyOnceWith(
    "chat",
    expect.objectContaining({ pathname: "/chat/main/b" }),
  );
});

/** Sends a drag event to an element, as `currentTarget` places the drop. */
function drag(
  type: string,
  dataTransfer: ReturnType<typeof createDataTransferStub>,
  handle: (event: DragEvent) => void,
): void {
  const target = document.createElement("div");
  // SAFETY: jsdom has no DragEvent. The organizer reads only these members besides Event.
  target.addEventListener(type, (event) => handle(event as DragEvent));
  const event = new Event(type, { bubbles: true, cancelable: true });
  target.dispatchEvent(Object.assign(event, { dataTransfer, clientY: -1 }));
}

it("moves a session between groups by drag, at once and back after a refusal", async () => {
  let rows: GatewaySessionRow[] = grouped();
  const reply = vi.fn<() => unknown>();
  const { sections, settle, sidebar, socket } = await startSidebar({
    handlers: {
      ...GROUPS,
      "sessions.list": () => page(rows),
      "sessions.patch": () => reply(),
    },
  });
  const { sessionOrganizer: organizer } = sidebar.owner;
  const move = async () => {
    const session = sidebar.list().rows.find(({ label }) => label === "loose");
    if (!session) {
      throw new Error("The session is gone.");
    }
    const transfer = createDataTransferStub();
    // SAFETY: the stub has the members that a drag of the sidebar uses.
    writeSessionDragData(transfer as unknown as DataTransfer, session.key, session.label);
    organizer.startSessionDrag(session);
    const over = (event: DragEvent) => organizer.sectionDrag(event, "category:Work", "Work");
    drag("dragover", transfer, over);
    expect(organizer.sessionDropTarget).toBe("category:Work");
    drag("drop", transfer, over);
    expect(organizer.sessionDropTarget).toBeNull();
    await vi.waitFor(() => expect(reply).toHaveBeenCalled());
  };

  const refused = Promise.withResolvers<unknown>();
  reply.mockReturnValue(refused.promise);
  await move();
  await settle();
  expect(sections()["category:Work"]).toContain("loose");
  refused.reject(new Error("Not today"));
  await vi.waitFor(() => {
    TestBed.tick();
    expect(sections()["ungrouped"]).toEqual(["loose"]);
    expect(sidebar.owner.sessionData.sessionMutationError).toContain("Not today");
  });

  reply.mockReset();
  rows = grouped().map((entry) =>
    entry.label === "loose" ? { ...entry, category: "Work" } : entry,
  );
  reply.mockReturnValue({ ok: true, key: "agent:main:loose", entry: rows[3] });
  await move();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(sections()["category:Work"]).toContain("loose");
  });
  expect(socket.calls("sessions.patch").at(-1)?.params).toMatchObject({
    key: "agent:main:loose",
    category: "Work",
  });
});

it("keeps pinned sessions out of the list and orders them by drag", async () => {
  const entry = (key: string) =>
    serializeSidebarEntry({ type: "session", key: `agent:main:${key}` });
  const onUpdateSidebarEntries = vi.fn<(entries: string[]) => void>();
  const { inputs, sections, settle, sidebar } = await startSidebar({
    rows: () => [row("a"), row("b"), row("c")],
    inputs: { sidebarEntries: [entry("a"), entry("b")], onUpdateSidebarEntries },
  });
  onUpdateSidebarEntries.mockImplementation((sidebarEntries) =>
    inputs.update((value) => ({ ...value, sidebarEntries })),
  );
  const pins = () =>
    sidebar.zone().entries.flatMap((item) => (item.type === "session" ? [item.key] : []));
  expect(pins()).toEqual(["agent:main:a", "agent:main:b"]);
  expect(sections()).toEqual({ ungrouped: ["c"] });

  const { sessionOrganizer: organizer } = sidebar.owner;
  const pinned = sidebar.zone().sessionRows.get("agent:main:b");
  if (!pinned) {
    throw new Error("The session is not pinned.");
  }
  const transfer = createDataTransferStub();
  // SAFETY: the stub has the members that a drag of the sidebar uses.
  writeSessionDragData(transfer as unknown as DataTransfer, pinned.key, pinned.label);
  organizer.startSessionDrag(pinned, true);
  const over = (event: DragEvent) =>
    organizer.sectionDrag(event, "pinned", undefined, true, "agent:main:a");
  drag("dragover", transfer, over);
  expect(organizer.sidebarZoneDropTarget).toEqual({ entry: entry("a"), position: "before" });
  drag("drop", transfer, over);
  await settle();
  expect(pins()).toEqual(["agent:main:b", "agent:main:a"]);

  organizer.setPersonalSessionPin("agent:main:b", false);
  await settle();
  expect(pins()).toEqual(["agent:main:a"]);
  expect(sections()["ungrouped"]?.toSorted()).toEqual(["b", "c"]);
});

it("stores a new order of the sections", async () => {
  let stored = GROUPS["sessions.groups.list"]();
  const put = vi.fn((params: unknown) => {
    // SAFETY: the client sends the groups and the sections in their new order.
    const { names, sectionOrder } = params as { names: string[]; sectionOrder: string[] };
    stored = { groups: names.map((name) => ({ name })), sectionOrder };
    return { ok: true, ...stored };
  });
  const { settle, sidebar } = await startSidebar({
    handlers: { "sessions.groups.list": () => stored, "sessions.groups.put": put },
    rows: grouped,
  });
  await sidebar.owner.sessionOrganizer.reorderSidebarSection(
    "category:Home",
    "category:Work",
    "before",
  );
  await settle();
  expect(put).toHaveBeenCalledOnce();
  expect(put.mock.calls[0]?.[0]).toMatchObject({
    sectionOrder: expect.arrayContaining(["category:Home", "category:Work"]),
  });
  expect(sidebar.list().sections.map(({ id }) => id)).toEqual([
    "category:Home",
    "category:Work",
    "ungrouped",
  ]);
});

it("refuses shared changes without the access for them", async () => {
  const { settle, sidebar, socket } = await startSidebar({
    handlers: { ...GROUPS, "sessions.patch": () => ({ ok: true }) },
    rows: grouped,
    auth: { role: "operator", scopes: ["operator.read"] },
  });
  const { owner } = sidebar;
  const session = sidebar.list().rows[0];
  if (!session) {
    throw new Error("The list is empty.");
  }
  await owner.sessionOrganizer.assignSessionCategory(session, "Home");
  await settle();
  expect(socket.calls("sessions.patch")).toEqual([]);
});

it("shows archived sessions when the filter asks for them", async () => {
  const list = vi.fn((params: unknown) =>
    // SAFETY: the client sends the list options.
    (params as { archived?: boolean }).archived
      ? page([row("stored", { archived: true })])
      : page([row("active")]),
  );
  const { sections, settle, sidebar } = await startSidebar({ handlers: { "sessions.list": list } });
  expect(sections()).toEqual({ ungrouped: ["active"] });
  const { owner } = sidebar;
  owner.sessionsStatusFilter = "archived";
  owner.sessionData.resetSessionList();
  await owner.sessionData.refreshSidebarSessions();
  await settle();
  expect(Object.values(sections()).flat()).toEqual(["stored"]);
});
