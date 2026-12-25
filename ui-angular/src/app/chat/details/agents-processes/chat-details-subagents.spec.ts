import type { DetailsSubagent } from "@ui/pages/chat/chat-details-snapshot.ts";
import { expect, it, vi } from "vitest";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { screen } from "../shell/testing/screen";
import { ChatDetailsSubagents } from "./chat-details-subagents";

/** Port of ui/src/pages/chat/components/chat-details-subagents.test.tsx. */
type Row = DetailsSubagent;

function mountSubagents(initial: readonly Row[], mobile = false) {
  const openChild = vi.fn();
  const openCollection = vi.fn();
  const view = mountView(
    ChatDetailsSubagents,
    { rows: initial, mobile, collapsed: false, workingLabel: "Working" },
    { outputs: { openSubagent: openChild, openSubagents: openCollection } },
  );
  return {
    host: view.host,
    ...screen(view.host),
    setRows: (rows: readonly Row[]) => view.set({ rows }),
    setCollapsed: (collapsed: boolean) => view.set({ collapsed }),
    text: () => view.host.textContent?.replaceAll(/\s+/gu, " ").trim(),
    openChild,
    openCollection,
  };
}

const text = (element: Element) => element.textContent?.replaceAll(/\s+/gu, " ").trim();

it.each([false, true])("shimmers only working names as status changes (mobile=%s)", (mobile) => {
  const { host, setRows } = mountSubagents(
    [{ key: "child", label: "Review", status: "running" }],
    mobile,
  );
  const name = () => host.querySelector(".chat-details-subagents__name")!;
  expect(name().classList.contains("text-shimmer")).toBe(true);
  for (const status of ["waiting", "queued", "done", "failed", "stopped", "running"] as const) {
    setRows([{ key: "child", label: "Review", status }]);
    expect(name().textContent).toBe("Review");
    expect(name().classList.contains("text-shimmer")).toBe(
      status === "running" || status === "waiting",
    );
  }
});

it.each([
  { mobile: false, limit: 5 },
  { mobile: true, limit: 3 },
])(
  "uses the total at the $limit-item boundary (mobile=$mobile), preserving child and collection intent",
  ({ mobile, limit }) => {
    const initial: Row[] = Array.from({ length: limit }, (_, index) => ({
      key: `child-${index}`,
      label: "Review",
      status: index === 1 ? "running" : "done",
      session: { startedAt: Date.now() - 3000 },
    }));
    const view = mountSubagents(initial, mobile);
    const buttons = view.all("button");
    expect(buttons).toHaveLength(limit);
    expect(buttons[0]!.getAttribute("aria-label")).toBe("Review Working");
    expect(buttons[0]!.querySelector(".chat-details-subagents__status")?.classList).toContain(
      "sr-only",
    );
    expect(buttons[0]!.querySelector(".chat-details-subagents__spinner")).not.toBeNull();
    expect(buttons[0]!.querySelector("app-elapsed-time")?.textContent).toBeTruthy();
    buttons[0]!.click();
    expect(view.openChild).toHaveBeenLastCalledWith("child-1");
    buttons[1]!.click();
    expect(view.openChild).toHaveBeenLastCalledWith("child-0");

    const more: Row[] = [...initial, { key: "last-child", label: "Review", status: "done" }];
    view.setRows(more);
    expect(view.all("button")).toHaveLength(1);
    view.button(new RegExp(`All subagents.*1 Working.*${limit} Done`, "u")).click();
    expect(view.openCollection).toHaveBeenCalledTimes(1);

    view.setRows(more.map(({ key, label }) => ({ key, label, status: "done" })));
    expect(view.all("button")).toHaveLength(1);
    view.button(`All subagents. ${limit + 1} Done`).click();
    expect(view.openCollection).toHaveBeenCalledTimes(2);
    expect(view.openChild).toHaveBeenCalledTimes(2);
  },
);

it("shows the collapsed working count until the last child settles", () => {
  const view = mountSubagents([]);
  const empty = () => view.host.firstElementChild!.childElementCount === 0;
  expect(empty()).toBe(true);
  view.setCollapsed(true);
  view.setRows([{ key: "waiting-child", label: "Waiting child", status: "waiting" }]);
  expect(view.get("img", "1 subagent running")).toBeTruthy();
  expect([view.query("button"), view.text()]).toEqual([null, "1 Working"]);
  view.setRows([
    { key: "waiting-child", label: "Waiting child", status: "waiting" },
    { key: "running-child", label: "Running child", status: "running" },
    { key: "failed-child", label: "Failed child", status: "failed" },
  ]);
  expect(text(view.get("img", "2 subagents running"))).toBe("2 Working");
  view.setRows([{ key: "waiting-child", label: "Waiting child", status: "done" }]);
  expect(empty()).toBe(true);
  view.setCollapsed(false);
  expect(view.button("Waiting child Done")).toBeTruthy();
});

it("summarizes at most two statuses and never shows Stopped", () => {
  const row =
    (status: Row["status"]) =>
    (key: string): Row => ({ key, label: key, status });
  const [working, waiting, queued, done, stopped] = [
    row("running"),
    row("waiting"),
    row("queued"),
    row("done"),
    row("stopped"),
  ];
  const { host, setRows } = mountSubagents([
    working("a"),
    waiting("b"),
    queued("c"),
    done("d"),
    stopped("e"),
    working("f"),
  ]);
  const summary = () => [...host.querySelectorAll(".chat-details-subagents__count")].map(text);
  expect(summary()).toEqual(["3 Working", "1 Queued"]);
  setRows([working("a"), waiting("b"), done("d"), stopped("e"), done("f"), working("g")]);
  expect(summary()).toEqual(["3 Working", "3 Done"]);
  setRows([done("a"), stopped("b"), done("c"), done("d"), done("e"), done("f")]);
  expect(summary()).toEqual(["6 Done"]);
  setRows(["a", "b", "c", "d", "e", "f"].map(stopped));
  expect(summary()).toEqual(["6 Done"]);
});

it("folds failed runs into Done without changing child outcomes", () => {
  const failed: Row = { key: "e", label: "E", status: "failed" };
  const view = mountSubagents([
    { key: "a", label: "A", status: "running" },
    { key: "b", label: "B", status: "waiting" },
    { key: "c", label: "C", status: "queued" },
    { key: "d", label: "D", status: "done" },
    failed,
    { key: "f", label: "F", status: "stopped" },
  ]);
  expect(view.button("All subagents. 2 Working, 1 Queued")).toBeTruthy();
  const shimmering = view.host.querySelectorAll(".chat-details-subagents__count.text-shimmer");
  expect([...shimmering].map((count) => count.getAttribute("data-status"))).toEqual(["running"]);
  view.setRows([failed]);
  view.button("E Failed").click();
  expect(view.openChild).toHaveBeenCalledExactlyOnceWith("e");
});

it("mutes finished list rows while working and queued rows keep full emphasis", () => {
  const { host, setRows } = mountSubagents([
    { key: "a", label: "A", status: "running" },
    { key: "b", label: "B", status: "waiting" },
    { key: "c", label: "C", status: "queued" },
    { key: "d", label: "D", status: "done" },
    { key: "e", label: "E", status: "failed" },
  ]);
  const muted = () =>
    [...host.querySelectorAll(".chat-details-subagents__row--finished")].map((row) =>
      row.getAttribute("data-subagent-session-key"),
    );
  expect(muted()).toEqual(["d", "e"]);
  setRows([
    { key: "a", label: "A", status: "stopped" },
    { key: "d", label: "D", status: "running" },
  ]);
  expect(muted()).toEqual(["a"]);
});
