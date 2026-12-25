import type { GatewaySessionRow } from "@ui/api/types.ts";
import { describe, expect, it } from "vitest";
import {
  countActiveSessionFilters,
  DEFAULT_SESSION_FILTERS,
  isSessionListFiltered,
  limitSessionList,
  PINNED_GROUP_ID,
  projectSessionList,
  sessionDeviceFilterOptions,
  sessionGroupFilterOptions,
  sessionGroupLabel,
  sortSessionRows,
} from "./sessions-list-projection";
import { sessionRow } from "./testing/sessions-fixture";

const project = (
  rows: GatewaySessionRow[],
  options: Partial<Parameters<typeof projectSessionList>[1]> = {},
) =>
  projectSessionList(rows, {
    groupBy: "none",
    categoryCatalog: [],
    agents: [],
    agentIdentityById: {},
    ...options,
  });

describe("projectSessionList", () => {
  it("lists nested subagents under their root and drops orphans", () => {
    const root = sessionRow("root");
    const child = sessionRow("subagent:one", { spawnedBy: root.key });
    const grandchild = sessionRow("subagent:two", { spawnedBy: child.key });
    const orphan = sessionRow("subagent:three", { spawnedBy: "agent:main:elsewhere" });
    const projection = project([grandchild, root, child, orphan]);
    expect(projection.rootKeys).toEqual([root.key]);
    expect(projection.subagents.get(root.key)?.map((row) => row.key)).toEqual([
      grandchild.key,
      child.key,
    ]);
    expect(projection.subagents.size).toBe(1);
  });

  it("tells agents with the same name apart", () => {
    const rows = ["east", "west", "ops"].map((id) => sessionRow("x", { key: `agent:${id}:main` }));
    const projection = project(rows, {
      groupBy: "agent",
      agents: [
        { id: "east", name: "Editor" },
        { id: "west", name: "editor" },
        { id: "ops", name: "Ops" },
      ],
    });
    const labels = projection.groups.map((group) => sessionGroupLabel(group, "agent"));
    expect(labels.toSorted()).toEqual(["Editor (east)", "Ops", "editor (west)"].toSorted());
  });

  it("keeps empty known categories as groups", () => {
    const projection = project([sessionRow("a", { category: "Research" })], {
      groupBy: "category",
      categoryCatalog: ["Empty", "Research"],
    });
    expect(projection.groups.map(({ id, rows }) => [id, rows.length])).toEqual(
      expect.arrayContaining([
        ["Empty", 0],
        ["Research", 1],
      ]),
    );
  });
});

describe("limitSessionList", () => {
  it("gives the places of collapsed pins to other rows", () => {
    const rows = [
      sessionRow("pin", { pinned: true }),
      sessionRow("a"),
      sessionRow("b"),
      sessionRow("c"),
    ];
    const open = limitSessionList(project(rows), 2, false);
    expect(open.rootKeys).toEqual([rows[0]!.key, rows[1]!.key]);
    expect(open.hiddenCount).toBe(2);
    const collapsed = limitSessionList(project(rows), 2, true);
    expect(collapsed.groups[0]).toMatchObject({ id: PINNED_GROUP_ID, rows: [], collapsed: true });
    expect(collapsed.rootKeys).toEqual([rows[1]!.key, rows[2]!.key]);
    expect(collapsed.hiddenCount).toBe(1);
  });
});

describe("sortSessionRows", () => {
  it("follows pin order, ignores shared pins, and then sorts by the column", () => {
    const rows = [
      sessionRow("shared", { pinned: true, updatedAt: 1 }),
      sessionRow("late", { updatedAt: 9 }),
      sessionRow("second", { updatedAt: 5 }),
      sessionRow("first", { updatedAt: 2 }),
    ];
    const pinRanks = new Map([
      [rows[3]!.key, 0],
      [rows[2]!.key, 1],
    ]);
    const sorted = sortSessionRows(rows, {
      column: "updated",
      direction: "desc",
      pinRanks,
      now: 10,
    });
    expect(sorted.map((row) => row.sessionId)).toEqual([
      "first-id",
      "second-id",
      "late-id",
      "shared-id",
    ]);
    expect(sorted.map((row) => row.pinned === true)).toEqual([true, true, false, false]);
  });
});

describe("filters", () => {
  it("counts only values that differ from the defaults", () => {
    expect(countActiveSessionFilters(DEFAULT_SESSION_FILTERS)).toBe(0);
    const changed = { ...DEFAULT_SESSION_FILTERS, includeGlobal: false, ownerFilter: "p" };
    expect(countActiveSessionFilters(changed)).toBe(2);
    expect(isSessionListFiltered(DEFAULT_SESSION_FILTERS, "  ")).toBe(false);
    expect(isSessionListFiltered(DEFAULT_SESSION_FILTERS, "x")).toBe(true);
  });

  it("keeps a selected value that the catalog no longer has", () => {
    expect(sessionGroupFilterOptions(["A"], "Gone").map(({ value }) => value)).toEqual([
      "",
      "A",
      "Gone",
    ]);
    expect(
      sessionDeviceFilterOptions([{ value: "gateway", label: "Studio" }], "node:x").map(
        ({ value, label }) => (value === "gateway" ? label : value),
      ),
    ).toEqual(["", "Studio", "unassigned", "node:x"]);
  });
});
