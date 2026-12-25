import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { UsageAggregates, UsageTotals } from "@ui/pages/usage/usage-state-types.ts";
import { usageResult, usageTotals } from "../state/testing/usage-fixture";
import { all, mountPart, one, text } from "../testing/mount-part";
import { UsageInsights } from "./insights";

const base = usageResult([]).aggregates;
const aggregates: UsageAggregates = {
  ...base,
  messages: { ...base.messages, total: 4, user: 2, assistant: 2 },
};
const totals = usageTotals(1040, 0, { input: 100, output: 40, cacheRead: 300, cacheWrite: 600 });
const averages = { durationCount: 0, avgDurationMs: 0, errorRate: 0 };

const mount = (current: UsageTotals, report = aggregates, throughputCostPerMin?: number) =>
  mountPart(
    UsageInsights,
    { totals: current, aggregates: report, averages: { ...averages, throughputCostPerMin } },
    [{ provide: APPLICATION_CONTEXT, useValue: null }],
  );
const card = (root: ParentNode, id: string) =>
  root.querySelector(`#usage-summary-hint-${id}`)?.closest(".usage-summary-card");
const rowWith = (root: ParentNode, name: string) =>
  all(root, ".usage-list-item").find((item) => item.textContent.toLowerCase().includes(name));

it("rates the cache only when it was measured", async () => {
  const { root, set } = await mount(usageTotals(0));
  for (const [input, cacheRead, label, tone] of [
    [0, 0, "—", undefined],
    [100, 0, "0.0%", "bad"],
    [50, 50, "50.0%", "warn"],
    [25, 75, "75.0%", "good"],
  ] as const) {
    await set({ totals: usageTotals(input, 0, { cacheRead, totalTokens: input + cacheRead }) });
    const cache = card(root, "cache-hit-rate")!;
    expect(text(cache, ".usage-summary-value")).toBe(label);
    for (const value of ["bad", "warn", "good"]) {
      expect(cache.classList.contains(`usage-summary-card--${value}`)).toBe(value === tone);
    }
  }
});

it("names agents and providers and keeps an open hint through a refresh", async () => {
  const used = { ...totals, totalTokens: 100, totalCost: 1 };
  const report: UsageAggregates = {
    ...aggregates,
    byModel: [
      { provider: "anthropic", model: "claude-opus-5.5", count: 2, totals: used },
      { provider: "github-copilot", model: "claude-opus-5.5", count: 1, totals: used },
    ],
    byAgent: [
      { agentId: "main", totals },
      { agentId: "research", totals },
    ],
  };
  const { root, set, settle } = await mount(totals, report);
  const cache = card(root, "cache-hit-rate");
  expect(text(cache, ".usage-summary-value")).toBe("30.0%");
  expect(text(cache, ".usage-summary-sub")).toBe("300 cached · 1.0K prompt");
  expect(
    all(root, ".usage-list-item .agent-row-chip").map((chip) => chip.dataset["agentId"]),
  ).toEqual(["main", "research"]);
  const subs = all(root, ".usage-list-item")
    .filter((item) => text(item, ".usage-list-label") === "claude-opus-5.5")
    .map((item) => text(item, ".usage-list-sub") ?? "");
  expect(subs).toHaveLength(2);
  expect(subs[0]).toMatch(/^Anthropic · /u);
  expect(subs[1]).not.toMatch(/^Anthropic · /u);

  const hints = all<HTMLButtonElement>(root, "button.usage-summary-hint");
  expect(hints).toHaveLength(3);
  for (const hint of hints) {
    expect([hint.type, hint.hasAttribute("title"), Boolean(hint.ariaLabel)]).toEqual([
      "button",
      false,
      true,
    ]);
    expect(hint.getAttribute("aria-description")).toBeTruthy();
  }
  const hint = hints[0]!;
  hint.click();
  await settle();
  const tooltip = () => document.querySelector('[role="tooltip"]');
  const opened = tooltip();
  expect(opened).not.toBeNull();
  expect(document.activeElement).toBe(hint);
  await set({
    totals: { ...totals, totalCost: 12 },
    aggregates: { ...report, messages: { ...report.messages, total: 8 } },
  });
  expect(root.querySelector("#usage-summary-hint-throughput")).toBe(hint);
  expect(tooltip()).toBe(opened);
  expect(document.activeElement).toBe(hint);
  expect(text(root, ".usage-summary-value")).toBe("8");
});

it("says when a cost is unknown or not complete", async () => {
  const unpriced = { ...totals, totalCost: 0, missingCostEntries: 3 };
  const { root } = await mount(
    unpriced,
    {
      ...aggregates,
      byProvider: [{ provider: "ollama", count: 1, totals: unpriced }],
      byModel: [{ model: "part-priced", count: 1, totals: { ...unpriced, totalCost: 0.111 } }],
    },
    0,
  );
  expect(text(rowWith(root, "part-priced"), ".usage-list-value")).toBe("$0.11 (Partial results)");
  const provider = rowWith(root, "ollama");
  expect(text(provider, ".usage-list-value")).toContain("Unpriced");
  expect(provider?.textContent).not.toContain("$0.00");
  expect(text(card(root, "throughput"), ".usage-summary-sub")).toBe("Unpriced");
});

it.each([
  [0, "$0.11 / min"],
  [1, "$0.11 / min (Partial results)"],
])("labels the cost per minute with %i missing prices", async (missingCostEntries, label) => {
  const { root } = await mount(
    { ...totals, totalCost: 0.111, missingCostEntries },
    aggregates,
    0.111,
  );
  expect(text(card(root, "throughput"), ".usage-summary-sub")).toBe(label);
});

it("adds up the ids of one provider and ranks errors by their share", async () => {
  const { root, set } = await mount(totals, {
    ...aggregates,
    byProvider: [
      { provider: "claude-cli", count: 1, totals: usageTotals(10, 1) },
      { provider: "anthropic", count: 2, totals: usageTotals(20, 2) },
    ],
    daily: [
      { date: "2026-05-01", tokens: 10, cost: 0, messages: 100, toolCalls: 0, errors: 5 },
      { date: "2026-05-02", tokens: 10, cost: 0, messages: 10, toolCalls: 0, errors: 1 },
      { date: "2026-05-03", tokens: 10, cost: 0, messages: 10, toolCalls: 0, errors: 0 },
    ],
  });
  const providers = all(root, ".usage-insight-card")[1]!;
  expect(all(providers, ".usage-list-item")).toHaveLength(1);
  expect(text(providers, ".usage-list-value")).toBe("$3.00");
  const errorRates = () =>
    all(root, ".usage-list--error").map((list) =>
      all(list, ".usage-list-value").map((value) => value.textContent.trim()),
    );
  expect(errorRates()).toEqual([["10.00%", "5.00%"]]);
  expect(one(root, ".usage-list--error .usage-list-bar > span").style.width).toBe("100%");
  await set({ hourlyMessages: [4, 0, 8], hourlyErrors: [1, 0, 4] });
  expect(errorRates()[1]).toEqual(["50.00%", "25.00%"]);
});
