import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { page, row } from "../session-data/testing/sidebar-fixture";
import { catalog, catalogSession } from "../catalogs/testing/catalog-fixture";
import { startSessionList } from "./testing/session-list-fixture";

const GROUPS = {
  "sessions.groups.list": () => ({
    groups: [{ name: "Work" }, { name: "Home" }],
    sectionOrder: ["category:Work", "category:Home", "ungrouped"],
  }),
};

it("shows the sections with their rows and follows the Gateway", async () => {
  let rows: GatewaySessionRow[] = [
    row("w1", { category: "Work", updatedAt: 3_000 }),
    row("h1", { category: "Home", updatedAt: 2_000 }),
    row("loose", { updatedAt: 1_000 }),
  ];
  const { all, emit, find, rowOf, shown } = await startSessionList({
    handlers: GROUPS,
    rows: () => rows,
  });
  expect(shown()).toEqual({
    "category:Work": ["w1"],
    "category:Home": ["h1"],
    ungrouped: ["loose"],
  });
  expect(all(".sidebar-session-group-toggle").map((toggle) => toggle.textContent?.trim())).toEqual([
    "Work",
    "Home",
    "Other",
  ]);
  const list = find('[data-session-section="category:Work"] [role="list"]');
  expect(list?.getAttribute("aria-label")).toBe("Work");

  const kept = rowOf("w1");
  const changed = { ...rows[0]!, label: "Renamed", unread: true };
  rows = [changed, ...rows.slice(1)];
  await emit("sessions.changed", {
    sessionKey: changed.key,
    agentId: "main",
    reason: "patch",
    ts: Date.now(),
    session: changed,
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(shown()["category:Work"]).toEqual(["Renamed"]);
  });
  expect(rowOf("w1")).toBe(kept);
});

it("names each row's place in the whole list, also of those outside the view", async () => {
  const { all, scroller } = await startSessionList({
    rows: () => Array.from({ length: 12 }, (_, i) => row(`s${i}`, { updatedAt: 1_000 - i })),
    inputs: { sessionKey: "agent:main:s9" },
    height: 96,
  });
  expect(scroller.clientHeight).toBe(96);
  const places = all("[data-session-window-key]").map((tree) => [
    tree.getAttribute("aria-posinset"),
    tree.getAttribute("aria-setsize"),
  ]);
  expect(places).toHaveLength(6);
  expect(places[0]).toEqual(["1", "12"]);
  // The open session stays, however far away.
  expect(places.at(-1)).toEqual(["10", "12"]);
});

it("says when the filter has no archived sessions", async () => {
  const { content, find, settle, sidebar } = await startSessionList();
  expect(find(".sidebar-session-empty-hint")).toBeNull();
  sidebar.owner.sessionsStatusFilter = "archived";
  await settle();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(content.querySelector(".sidebar-session-empty-hint")?.textContent).toBe(
      "No archived sessions.",
    );
  });
});

it("shows why the list could not load, and dismisses it", async () => {
  let fails = false;
  const { context, find, settle } = await startSessionList({
    handlers: {
      "sessions.list": () => {
        if (fails) {
          throw new Error("No list today");
        }
        return page([row("a")]);
      },
    },
  });
  fails = true;
  await context.sessions.refresh({ force: true }).catch(() => undefined);
  await settle();
  const error = () => find("[data-sidebar-session-error]");
  expect(error()?.textContent).toContain("No list today");
  error()?.querySelector<HTMLButtonElement>("button[aria-label]")?.click();
  await settle();
  expect(error()).toBeNull();
  // The sessions that are known stay.
  expect(find('[data-session-key="agent:main:a"]')).not.toBeNull();
});

it("shows more of a section and fewer again, and keeps the focus", async () => {
  const { all, find, settle } = await startSessionList({
    rows: () => Array.from({ length: 30 }, (_, i) => row(`s${i}`, { updatedAt: 1_000 - i })),
  });
  const count = () => all("[data-session-window-key]").length;
  const buttons = () => all(".sidebar-session-pagination__button") as HTMLButtonElement[];
  const initial = count();
  expect(initial).toBeLessThan(30);
  expect(buttons().map((button) => button.textContent?.trim())).toEqual(["Show more"]);
  buttons()[0]!.click();
  await settle();
  expect(count()).toBeGreaterThan(initial);
  while (buttons().length > 1) {
    buttons()[0]!.click();
    await settle();
  }
  expect(count()).toBe(30);
  expect(buttons()[0]?.textContent?.trim()).toBe("Collapse");
  buttons()[0]!.focus();
  buttons()[0]!.click();
  await settle();
  expect(count()).toBe(initial);
  expect(document.activeElement).toBe(find(".sidebar-session-pagination__button"));
});

it("keeps the focus on the button that stays when the second one collapses the section", async () => {
  const { all, settle } = await startSessionList({
    rows: () => Array.from({ length: 45 }, (_, i) => row(`s${i}`, { updatedAt: 1_000 - i })),
  });
  const buttons = () => all(".sidebar-session-pagination__button") as HTMLButtonElement[];
  buttons()[0]!.click();
  await settle();
  const [more, less] = buttons();
  less!.focus();
  less!.click();
  await settle();
  expect(buttons()).toEqual([more]);
  expect(document.activeElement).toBe(more);
});

it("hands the focus to the list when the button for more sessions has gone with the last page", async () => {
  const known = [row("a", { updatedAt: 2_000 }), row("b", { updatedAt: 1_000 })];
  const { content, find } = await startSessionList({
    handlers: {
      "sessions.list": (params: unknown) =>
        // SAFETY: the client sends the list options.
        (params as { offset?: number }).offset === 1
          ? page(known.slice(1), { totalCount: 2, hasMore: false, nextOffset: null, offset: 1 })
          : page(known.slice(0, 1), { totalCount: 2, hasMore: true, nextOffset: 1, offset: 0 }),
    },
  });
  const more = () => find<HTMLButtonElement>(".sidebar-session-pagination--roster button");
  await vi.waitFor(() => {
    TestBed.tick();
    expect(more()).not.toBeNull();
  });
  more()!.focus();
  more()!.click();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(more()).toBeNull();
    expect(document.activeElement).toBe(
      content.querySelector(".sidebar-recent-sessions:not(.sidebar-recent-sessions--pinned)"),
    );
  });
});

it("draws the catalogs in their place between the sections", async () => {
  const { all, find } = await startSessionList({
    handlers: {
      "sessions.catalog.list": () => ({
        catalogs: [catalog([catalogSession("thread-1")])],
      }),
    },
    rows: () => [row("a")],
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(find('[data-session-section="catalog:codex"]')).not.toBeNull();
  });
  expect(all("[data-session-section]").map((section) => section.tagName.toLowerCase())).toContain(
    "app-session-catalog-groups",
  );
});

it("shows where a child session can be dropped to leave its parent", async () => {
  const { content, find, settle, sidebar } = await startSessionList({ rows: () => [row("a")] });
  const { sessionOrganizer } = sidebar.owner;
  const [session] = sidebar.list().rows;
  sessionOrganizer.startSessionDrag({ ...session!, isChild: true });
  sidebar.owner.invalidate();
  await settle();
  expect(find("[data-session-root-drop]")?.textContent?.trim()).toBe("Move to top level");
  sessionOrganizer.finishSessionDrag();
  sidebar.owner.invalidate();
  await settle();
  expect(content.querySelector("[data-session-root-drop]")).toBeNull();
});

it("pages each section on its own", async () => {
  const { find, settle, shown } = await startSessionList({
    handlers: { "sessions.groups.list": () => ({ groups: [{ name: "Alpha" }], sectionOrder: [] }) },
    rows: () =>
      Array.from({ length: 17 }, (_, i) => [
        row(`t${i}`, { updatedAt: 1_000 - i }),
        row(`a${i}`, { category: "Alpha", updatedAt: 1_000 - i }),
      ]).flat(),
  });
  const counts = () =>
    Object.fromEntries(Object.entries(shown()).map(([id, names]) => [id, names.length]));
  expect(counts()).toEqual({ "category:Alpha": 15, ungrouped: 15 });
  find('[data-session-section="ungrouped"] .sidebar-session-pagination__button')!.click();
  await settle();
  expect(counts()).toEqual({ "category:Alpha": 15, ungrouped: 17 });
});

it("shows a lone list without a heading, even if it was closed before", async () => {
  const { find, rowOf, settle, sidebar } = await startSessionList({ rows: () => [row("other")] });
  sidebar.owner.sessionOrganizer.saveCollapsedSessionSections(new Set(["ungrouped"]));
  await settle();
  expect(find(".sidebar-recent-sessions__head")).toBeNull();
  expect(rowOf("other")).not.toBeNull();
});

it("shows no row for the main session", async () => {
  const { all } = await startSessionList({ rows: () => [row("main")] });
  expect(all(".sidebar-recent-session")).toEqual([]);
});

it("keeps an open child session reachable without its parent", async () => {
  const { rowOf } = await startSessionList({
    rows: () => [row("child", { spawnedBy: "agent:main:missing", label: "Reachable orphan" })],
    inputs: { sessionKey: "agent:main:child" },
  });
  expect(rowOf("child")?.textContent).toContain("Reachable orphan");
  expect(rowOf("child")?.classList).not.toContain("sidebar-recent-session--child");
});
