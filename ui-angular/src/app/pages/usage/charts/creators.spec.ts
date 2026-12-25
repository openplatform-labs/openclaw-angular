import type { SessionUsageCreator } from "@openclaw-src/shared/usage-types.ts";
import { usageTotals } from "../state/testing/usage-fixture";
import { all, mountPart, one, text, texts } from "../testing/mount-part";
import { UsageCreators } from "./creators";

const human = (id: string, label: string): SessionUsageCreator => ({
  key: `profile:opaque-${id}`,
  actor: { type: "human", id, label },
});

function group(creator: SessionUsageCreator, tokens = 0, cost = 0, sessionCount = 2) {
  return {
    ...creator,
    totals: usageTotals(tokens, cost),
    sessionCount,
    daily: [],
    sessionActivity: [],
  };
}

async function mount(
  groups: ReturnType<typeof group>[],
  metric: "tokens" | "cost" = "tokens",
  selectedKey: string | null = null,
) {
  const view = await mountPart(UsageCreators, { groups, selectedKey, metric });
  const selected: string[] = [];
  view.part.creatorSelect.subscribe((key) => selected.push(key));
  return { ...view, selected, rows: () => all<HTMLTableRowElement>(view.root, "tbody tr") };
}

const ranked = () =>
  Array.from({ length: 12 }, (_, index) =>
    group(human(String(index), `Creator ${index}`), (12 - index) * 100, 12 - index),
  );

it("hides a single creator, who only repeats the totals of the page", async () => {
  for (const groups of [[], [group(human("solo", "Solo"))], [group({ key: "unattributed:old" })]]) {
    const { root } = await mount(groups, "cost");
    expect(root.querySelector(".usage-creators")).toBeNull();
  }
  const { root } = await mount([group(human("solo", "Solo"))], "cost", "profile:opaque-solo");
  expect(root.querySelector(".usage-creators")).not.toBeNull();
});

it("keeps tables, rows, focus and the open rest when the metric changes", async () => {
  const { root, rows, set } = await mount(ranked());
  const tables = all(root, "table");
  const before = rows();
  const more = one<HTMLDetailsElement>(root, "details");
  more.open = true;
  const focused = one<HTMLButtonElement>(before[9]!, "button");
  focused.focus();

  await set({ metric: "cost" });
  expect(all(root, "table")).toEqual(tables);
  expect(rows().every((row, index) => row === before[index])).toBe(true);
  expect(document.activeElement).toBe(focused);
  expect(root.querySelector("details")).toBe(more);
  expect(more.open).toBe(true);
  expect(all(root, "td:nth-child(3).usage-creator-primary")).toHaveLength(12);
});

it("updates kept rows through refresh, another order and the limit of the first part", async () => {
  const initial = ranked();
  const { root, rows, set, selected } = await mount(initial);
  const before = rows();
  one<HTMLDetailsElement>(root, "details").open = true;
  const refreshed = initial.map((entry, index) =>
    group(
      human(String(index), `Updated ${index}`),
      entry.totals.totalTokens * 2,
      entry.totals.totalCost * 3,
      4,
    ),
  );
  await set({ groups: refreshed, selectedKey: initial[9]!.key });
  expect(rows().every((row, index) => row === before[index])).toBe(true);
  expect(texts(before[9]!, "td")).toEqual(["600", "$9.00", "4"]);
  expect(before[9]!.textContent).toContain("Updated 9");
  expect(before[9]!.classList.contains("selected")).toBe(true);
  expect(one(before[9]!, "button").getAttribute("aria-pressed")).toBe("true");
  const share = one(before[0]!, ".usage-creator-track span").style.width;
  expect(Number.parseFloat(share)).toBeCloseTo((2400 / 15600) * 100, 2);
  one<HTMLButtonElement>(before[9]!, "button").click();
  expect(selected).toEqual([initial[9]!.key]);

  const reordered = refreshed.map((entry, index) =>
    group(
      entry,
      entry.totals.totalTokens,
      index === 9 ? 100 : index === 6 ? 99 : index === 0 ? 1 : 12 - index,
      entry.sessionCount,
    ),
  );
  await set({ groups: reordered, metric: "cost" });
  expect(texts(root, ".usage-creator-label")).toEqual(
    [9, 6, 1, 2, 3, 4, 5, 7, 8, 10, 0, 11].map((index) => `Updated ${index}`),
  );
  expect(rows()[1]).toBe(before[6]);
  expect(rows()[9]).toBe(before[10]);
  expect(one<HTMLDetailsElement>(root, "details").open).toBe(true);

  const top = one(root, "table");
  await set({ groups: reordered.filter((_, index) => (index > 0 && index < 8) || index === 9) });
  expect(root.querySelector("table")).toBe(top);
  expect(root.querySelector("details")).toBeNull();
  await set({ groups: reordered });
  expect(one<HTMLDetailsElement>(root, "details").open).toBe(false);
});

it.each([
  { actor: undefined, label: "Not recorded" },
  { actor: { type: "system" as const }, label: "System" },
])("names $label creators without showing their key", async ({ actor, label }) => {
  const { root, selected } = await mount([
    group({ key: "unattributed:opaque-key", actor }),
    group({ key: "unattributed:companion" }),
  ]);
  const button = one<HTMLButtonElement>(root, "tbody button");
  expect(button.textContent).toContain(label);
  expect(root.textContent).not.toContain("opaque-key");
  expect(root.textContent).toContain("not by who sent each message");
  button.click();
  expect(selected).toEqual(["unattributed:opaque-key"]);
});

it.each([
  ["telegram:group:-100123:topic:2051", "Telegram group · topic 2051"],
  ["200482621", "Telegram user 200482621"],
  ["telegram:200482621", "Telegram user 200482621"],
  ["telegram:group:-100123", "Telegram group"],
])("names the channel creator %s as %s", async (id, label) => {
  const { root } = await mount([
    group({
      key: JSON.stringify(["human", "channel", "main", "telegram", "default", id]),
      actor: {
        type: "human",
        id,
        identity: { type: "legacy", actorType: "human", source: null, id },
      },
    }),
    group({ key: "unattributed:companion" }),
  ]);
  expect(text(root, ".usage-creator-label")).toBe(label);
});

it("tells unknown, partly known and free costs apart", async () => {
  const unpriced = group(human("unpriced", "Unpriced"), 100);
  unpriced.totals.missingCostEntries = 1;
  const partial = group(human("partial", "Partial"), 75, 0.111);
  partial.totals.missingCostEntries = 1;
  const { rows } = await mount([unpriced, partial, group(human("free", "Free"), 50)]);
  expect(rows().map((row) => texts(row, "td"))).toEqual([
    ["100", "Unpriced", "2"],
    ["75", "$0.11 (Partial results)", "2"],
    ["50", "$0.00", "2"],
  ]);
});
