import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { buildCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import {
  catalogRouteSessionKey,
  openCatalogSession,
  readCatalogViews,
  toggleCatalogPage,
  type CatalogGroupView,
} from "./catalog-view-model";
import { catalog, catalogHost, catalogSession } from "./testing/catalog-fixture";

const only = <T>(values: readonly T[]): T => {
  const [value] = values;
  if (value === undefined || values.length !== 1) {
    throw new Error(`Expected one value, got ${values.length}.`);
  }
  return value;
};
const names = (group: CatalogGroupView | undefined) => group?.page?.rows.map((row) => row.label);

it("lists sessions by project, newest first within the page limit", () => {
  const sessions = [
    ...Array.from({ length: 7 }, (_, index) => catalogSession(`a${index}`, { cwd: "/work/a" })),
    catalogSession("b", { cwd: "/work/b", status: "running" }),
    catalogSession("loose"),
  ];
  const { host } = catalogHost([catalog(sessions)]);
  const read = () => only(only(readCatalogViews(host)).hosts);
  const { groups, ungrouped, heading, total } = read();
  expect({ heading, total }).toEqual({ heading: false, total: 9 });
  expect(groups.map(({ label, running, total: count }) => [label, running, count])).toEqual([
    ["a", false, 7],
    ["b", true, 1],
  ]);
  expect(names(groups[0])).toEqual(["a0", "a1", "a2", "a3", "a4"]);
  expect(ungrouped.rows.map((row) => row.label)).toEqual(["loose"]);
  expect(ungrouped.toggle).toBeNull();

  const page = groups[0]?.page;
  if (!page) {
    throw new Error("The first group is collapsed.");
  }
  expect(page.toggle?.expanded).toBe(false);
  toggleCatalogPage(host, page);
  const expanded = read().groups[0]?.page;
  expect(expanded?.rows).toHaveLength(7);
  expect(expanded?.toggle?.expanded).toBe(true);
  if (expanded) {
    toggleCatalogPage(host, expanded);
  }
  expect(names(read().groups[0])).toHaveLength(5);
});

it("keeps groups collapsed under the section ids of earlier versions", () => {
  const { host, collapsed } = catalogHost([
    catalog([
      catalogSession("custom", { customGroup: "repo" }),
      catalogSession("project", { cwd: "custom:repo" }),
    ]),
  ]);
  const legacy = "catalog-project:codex:gateway:local:custom:repo";
  collapsed.add(legacy);
  const read = () => only(only(readCatalogViews(host)).hosts).groups;
  expect(read().map((group) => [group.kind, group.collapsed, group.page, group.toggleId])).toEqual(
    expect.arrayContaining([
      ["custom", true, null, legacy],
      ["project", true, null, legacy],
    ]),
  );
  expect(read().every((group) => group.total === 1)).toBe(true);
  collapsed.delete(legacy);
  expect(read().map((group) => group.toggleId)).toEqual(
    expect.arrayContaining([
      "catalog-custom:codex:gateway:local:custom:repo",
      "catalog-project:codex:gateway:local:project:custom:repo",
    ]),
  );
});

it("reads nothing below a collapsed catalog but still says that it works", () => {
  const { host, collapsed } = catalogHost([catalog([catalogSession("a", { status: "running" })])]);
  collapsed.add("catalog:codex");
  const view = only(readCatalogViews(host));
  expect(view).toMatchObject({
    collapsed: true,
    hosts: [],
    running: true,
    sectionId: "catalog:codex",
  });
});

it("shows the session that continues a catalog session", () => {
  const { host } = catalogHost([
    catalog([catalogSession("a", { sessionKey: "agent:main:adopted" }), catalogSession("b")]),
  ]);
  // SAFETY: the view model hands the row on and reads one field.
  const live = { key: "agent:main:adopted", isRunVisuallyActive: true } as SidebarRecentSession;
  host.catalogSessionRows.mockReturnValue(new Map([[live.key, live]]));
  host.getRouteSessionKey.mockReturnValue(live.key);
  const { rows } = only(only(readCatalogViews(host)).hosts).ungrouped;
  expect(rows.map(({ key, active, running, session }) => [key, active, running, session])).toEqual([
    [live.key, true, true, live],
    [
      buildCatalogSessionKey(
        { catalogId: "codex", hostId: "gateway:local", threadId: "b" },
        "main",
      ),
      false,
      false,
      undefined,
    ],
  ]);
  expect(rows[0]?.identityKey).toBe(
    buildCatalogSessionKey({ catalogId: "codex", hostId: "gateway:local", threadId: "a" }),
  );
});

it("offers a further page, a retry after a failure, and neither while all rows do not show", () => {
  const sessions = Array.from({ length: 6 }, (_, index) => catalogSession(`s${index}`));
  const more = catalog(sessions, {}, { nextCursor: "2" });
  const { host } = catalogHost([more]);
  host.catalogProjectGrouping = "none";
  const read = () => only(readCatalogViews(host));
  expect(read().loadMoreLabel).toBeNull();
  const { ungrouped } = only(read().hosts);
  toggleCatalogPage(host, ungrouped);
  expect(read().loadMoreLabel).toBe("Show more");
  host.sessionData.loadingMoreSessionCatalogIds.add("codex");
  expect(read()).toMatchObject({ loadingMore: true, loadMoreLabel: "Loading…" });

  const failed = catalog(
    [],
    { requiresFreshList: true },
    { connected: false, error: { code: "unavailable", message: "No route" } },
  );
  const view = only(readCatalogViews(catalogHost([failed]).host));
  expect(view.loadMoreLabel).toBe("Retry");
  expect(view.error).toContain("No route");
  expect(only(view.hosts).error).toContain("No route");
});

it("opens a session in the viewer, or in the terminal when the user prefers it", () => {
  const { host } = catalogHost([catalog([catalogSession("a", { canOpenTerminal: true })])]);
  const row = only(only(only(readCatalogViews(host)).hosts).ungrouped.rows);
  openCatalogSession(host, row);
  expect(host.prepareSessionNavigation).toHaveBeenCalledWith(
    row.key,
    row.menu.navigation.pathname,
    undefined,
  );
  expect(host.onNavigate).toHaveBeenCalledExactlyOnceWith("chat", row.menu.navigation);

  host.onNavigate.mockClear();
  host.prepareSessionNavigation.mockClear();
  host.catalogOpenTarget = "terminal";
  openCatalogSession(host, row);
  expect(host.prepareSessionNavigation).not.toHaveBeenCalled();
  expect(host.onNavigate).toHaveBeenCalledExactlyOnceWith("terminal", expect.anything());
});

it("knows the open catalog session only on pages that show one", () => {
  const { host } = catalogHost();
  host.getRouteSessionKey.mockReturnValue("agent:main:open");
  expect(catalogRouteSessionKey(host)).toBe("agent:main:open");
  host.activeRouteId = "cron";
  expect(catalogRouteSessionKey(host)).toBe("");
});
