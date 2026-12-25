import { TestBed } from "@angular/core/testing";
import { serializeSidebarEntry } from "@ui/app-navigation.ts";
import { row } from "../session-data/testing/sidebar-fixture";
import { startSessionList } from "./testing/session-list-fixture";

const entry = (key: string) => serializeSidebarEntry({ type: "session", key: `agent:main:${key}` });

it("stands above the list and does not repeat its rows there", async () => {
  const { all, shown } = await startSessionList({
    rows: () => [row("a"), row("b"), row("c")],
    inputs: { sidebarEntries: [entry("c"), entry("a")] },
  });
  expect(shown()).toEqual({ pinned: ["c", "a"], ungrouped: ["b"] });
  expect(
    all("[data-session-section]").map((section) => section.getAttribute("data-session-section")),
  ).toEqual(["pinned", "ungrouped"]);
});

it("shows a snoozed session again when its time is over", async () => {
  const { shown } = await startSessionList({
    rows: () => [row("a", { snoozedUntil: Date.now() + 1_500 }), row("b")],
    inputs: { sidebarEntries: [entry("a"), entry("b")] },
  });
  expect(shown()["pinned"]).toEqual(["b"]);
  await vi.waitFor(() => {
    TestBed.tick();
    expect(shown()["pinned"]).toEqual(["a", "b"]);
  }, 4_000);
});
