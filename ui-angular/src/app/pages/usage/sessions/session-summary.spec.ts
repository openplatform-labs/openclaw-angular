import { usageTotals } from "../state/testing/usage-fixture";
import { mountPart, texts, useLocale } from "../testing/mount-part";
import { SessionSummary } from "./session-summary";

const totals = usageTotals(1040, 0);

it("counts roles and tools in whole sentences", async () => {
  const { root } = await mountPart(SessionSummary, {
    session: {
      key: "agent:main:test",
      channel: "telegram",
      model: "example",
      usage: {
        ...totals,
        messageCounts: { total: 5, user: 3, assistant: 2, toolCalls: 6, toolResults: 6, errors: 0 },
        toolUsage: { totalCalls: 6, uniqueTools: 4, tools: [] },
      },
    },
  });
  expect(texts(root, ".session-summary-meta").slice(0, 2)).toEqual([
    "3 user · 2 assistant",
    "4 tools used",
  ]);
  expect(texts(root, ".usage-badges > *")).toEqual(["channel:telegram", "model:example"]);
});

it("writes activity and costs the way the language does", async () => {
  await useLocale("de");
  const first = Date.UTC(2026, 0, 2, 12, 0);
  const last = Date.UTC(2026, 0, 2, 13, 30);
  const priced = { ...totals, totalCost: 1234.5 };
  const { root } = await mountPart(SessionSummary, {
    session: {
      key: "example",
      usage: {
        ...priced,
        modelUsage: [{ provider: "example", model: "example", count: 1, totals: priced }],
        firstActivity: first,
        lastActivity: last,
      },
    },
  });
  expect(root.textContent).toContain(
    new Intl.DateTimeFormat("de", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).formatRange(first, last),
  );
  expect(root.textContent).toContain(
    new Intl.NumberFormat("de", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(1234.5),
  );
});

it.each([
  { name: "unknown", cost: 0, missingCostEntries: 1, shown: "Unpriced" },
  { name: "partly known", cost: 0.111, missingCostEntries: 1, shown: "$0.11 (Partial results)" },
  { name: "free", cost: 0, missingCostEntries: 0, shown: "$0.00" },
])("labels a model whose cost is $name", async ({ cost, missingCostEntries, shown }) => {
  const model = { ...totals, totalCost: cost, missingCostEntries };
  const { root, set } = await mountPart(SessionSummary, {
    session: {
      key: "example",
      usage: {
        ...model,
        modelUsage: [{ provider: "example", model: "example", count: 1, totals: model }],
      },
    },
  });
  expect(texts(root, ".usage-list-value")).toEqual([shown]);
  await set({ session: { key: "example", usage: null } });
  expect(texts(root, ".usage-empty-block")).toHaveLength(1);
});
