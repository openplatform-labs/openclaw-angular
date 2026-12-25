import { buildProviderSeries } from "@ui/pages/usage/provider-series.ts";
import type { CostDailyEntry } from "@ui/pages/usage/usage-state-types.ts";
import { usageDay } from "../state/testing/usage-fixture";
import {
  all,
  countDateFormats,
  key,
  mountPart,
  one,
  text,
  texts,
  useLocale,
} from "../testing/mount-part";
import { DailyChart, type DaySelection } from "./daily-chart";
import { chartCalendar, formatAxisCost, niceCeiling } from "./daily-chart.model";

const rangeOf = (daily: readonly CostDailyEntry[]) => ({
  startDate: daily[0]!.date,
  endDate: daily.at(-1)!.date,
  complete: true,
});

async function mountChart(
  daily: CostDailyEntry[],
  metric: "tokens" | "cost" = "cost",
  breakdown: "total" | "by-type" | "by-provider" = "total",
  providers = buildProviderSeries([]),
) {
  const view = await mountPart(DailyChart, {
    daily,
    range: rangeOf(daily),
    metric,
    breakdown,
    providers,
  });
  return { ...view, bars: () => all<HTMLButtonElement>(view.root, ".daily-bar-wrapper") };
}

const height = (bar: Element) => one(bar, ".daily-bar").style.height;
const segments = (bar: Element) =>
  all(bar, ".cost-segment").map((segment) => ({
    grow: segment.style.flexGrow,
    background: segment.style.background,
  }));

describe("DailyChart", () => {
  it("reuses date labels across value updates and keeps every day accessible across ranges", async () => {
    const dates = Array.from({ length: 180 }, (_, index) =>
      new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    );
    const days = (from: number, count: number, tokens: number) =>
      dates.slice(from, from + count).map((date) => usageDay(date, tokens, tokens / 100));
    const { root, set, settle, bars } = await mountChart(days(0, 180, 100), "tokens");
    const names = () => bars().map((bar) => bar.getAttribute("aria-label"));
    expect(names()).toHaveLength(180);
    expect(names().every((name) => name?.includes("100"))).toBe(true);
    expect(texts(root, ".daily-bar-label").filter(Boolean)).toHaveLength(7);
    expect(all(root, ".daily-bar-label:not(.daily-bar-label--hidden)")).toHaveLength(7);

    const first = bars()[0];
    const formats = countDateFormats();
    await set({ daily: days(0, 180, 200) });
    expect(formats()).toBe(0);
    expect(bars()[0]).toBe(first);
    expect(names().every((name) => name?.includes("200"))).toBe(true);
    expect(names()[0]).toContain("$2.00");

    await useLocale("de");
    await settle();
    expect(bars()[0]).toBe(first);
    expect(names()[0]).toContain("1. Januar 2026");

    await set({ daily: days(0, 4, 200), range: rangeOf(days(0, 4, 200)) });
    expect(bars()).toHaveLength(4);
    expect(texts(root, ".daily-bar-label").every(Boolean)).toBe(true);
    await set({ daily: days(1, 4, 200), range: rangeOf(days(1, 4, 200)) });
    expect(bars()).toHaveLength(4);
    expect(names()[0]).toContain("2. Januar 2026");
  });

  it("selects days with the mouse and the keyboard", async () => {
    const { part, root, bars, set } = await mountChart([
      usageDay("2026-05-04", 500, 0.2),
      usageDay("2026-05-05", 100, 0.1),
    ]);
    const selections: DaySelection[] = [];
    part.daySelect.subscribe((selection) => selections.push(selection));
    const days = ["2026-05-04", "2026-05-05"];
    const bar = bars()[0]!;
    bar.focus();
    bar.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));
    expect(selections.pop()).toEqual({ day: "2026-05-04", extend: true, days });
    await set({ selectedDays: ["2026-05-04"] });
    expect(bars()[0]).toBe(bar);
    expect(document.activeElement).toBe(bar);
    expect(bar.getAttribute("aria-pressed")).toBe("true");
    expect(bars().map((entry) => entry.classList.contains("daily-bar-wrapper--dim"))).toEqual([
      false,
      true,
    ]);

    expect(key(bar, "Enter")).toBe(true);
    expect(selections.pop()).toEqual({ day: "2026-05-04", extend: false, days });
    expect(key(bar, " ", { shiftKey: true })).toBe(true);
    expect(selections.pop()).toEqual({ day: "2026-05-04", extend: true, days });
    expect(key(bar, "a")).toBe(false);
    expect(selections).toEqual([]);
    bar.blur();
    await set({ selectedDays: [] });
    expect(all(root, ".daily-bar-wrapper--dim")).toHaveLength(0);
  });

  it.each([
    { costs: [1, 100], labels: ["$100", "$50", "$0"], stacked: false },
    { costs: [0.004, 0.008], labels: ["$0.010", "$0.005", "$0.000"], stacked: false },
    { costs: [0.00001], labels: ["$0.000010", "$0.000005", "$0.000000"], stacked: true },
    {
      costs: Array.from({ length: 15 }, (_, index) => index + 1),
      labels: ["$20", "$10", "$0"],
      stacked: false,
    },
  ])("scales bars and labels alike for $costs", async ({ costs, labels, stacked }) => {
    const daily = costs.map((cost, index) => ({
      ...usageDay(`2026-05-${String(index + 1).padStart(2, "0")}`, 1_000, cost),
      ...(stacked ? { inputCost: 0.000004, outputCost: 0.000006 } : {}),
    }));
    const { root, bars, settle } = await mountChart(daily, "cost", stacked ? "by-type" : "total");
    expect(texts(root, ".daily-chart-scale span")).toEqual(labels);
    const highest = Math.max(...bars().map((bar) => Number.parseFloat(height(bar))));
    expect(highest).toBeLessThanOrEqual(100);
    expect(highest).toBeGreaterThan(40);
    if (stacked) {
      bars()[0]!.focus();
      await settle();
      expect(texts(root, ".daily-chart-tip span")).toEqual(["Output$0.000006", "Input$0.000004"]);
    }
  });

  it.each([
    { cost: 0, missing: 1, expected: "Unpriced" },
    { cost: 0.22, missing: 1, expected: "$0.22 (Partial results)" },
    { cost: 0, missing: 0, expected: "$0.00" },
  ])("labels a $cost day with $missing missing prices", async ({ cost, missing, expected }) => {
    const { root, bars, settle } = await mountChart([
      { ...usageDay("2026-05-01", 1_000, cost), missingCostEntries: missing },
    ]);
    expect(bars()[0]!.getAttribute("aria-label")?.endsWith(`, ${expected}`)).toBe(true);
    bars()[0]!.focus();
    await settle();
    expect(text(root, ".daily-chart-tip strong")?.endsWith(`· ${expected}`)).toBe(true);
    bars()[0]!.blur();
    await settle();
    expect(root.querySelector(".daily-chart-tip")).toBeNull();
  });

  it("stacks each day by provider", async () => {
    const series = buildProviderSeries([
      { date: "2026-05-01", provider: "openai", model: "a", tokens: 300, cost: 0, count: 1 },
      { date: "2026-05-01", provider: "anthropic", model: "b", tokens: 100, cost: 0, count: 1 },
      { date: "2026-05-02", provider: "anthropic", model: "b", tokens: 100, cost: 0, count: 1 },
    ]);
    const { root, bars, settle } = await mountChart(
      [usageDay("2026-05-01", 400), usageDay("2026-05-02", 100)],
      "tokens",
      "by-provider",
      series,
    );
    expect(segments(bars()[0]!)).toEqual([
      { grow: "300", background: "var(--chart-series-1)" },
      { grow: "100", background: "var(--chart-series-2)" },
    ]);
    expect(segments(bars()[1]!)).toEqual([{ grow: "100", background: "var(--chart-series-2)" }]);
    bars()[0]!.focus();
    await settle();
    expect(text(root, ".daily-chart-tip strong")).toContain(" · 400");
    expect(texts(root, ".daily-chart-tip span")).toEqual(["OpenAI300", "Anthropic100"]);
    expect(texts(root, ".daily-chart-legend li")).toEqual(["OpenAI 60%", "Anthropic 40%"]);
  });

  it.each([
    { metric: "cost", missing: 0, legend: ["Anthropic 60%", "OpenAI 40%"] },
    { metric: "cost", missing: 1, legend: ["Anthropic", "OpenAI"] },
    { metric: "tokens", missing: 1, legend: ["OpenAI 75%", "Anthropic 25%"] },
  ] as const)(
    "shows $metric shares only when they are exact with $missing missing prices",
    async ({ metric, missing, legend }) => {
      const daily = [
        { ...usageDay("2026-05-01", 300, 0.4), missingCostEntries: missing },
        usageDay("2026-05-02", 100, 0.6),
      ];
      const series = buildProviderSeries([
        { date: "2026-05-01", provider: "openai", model: "a", tokens: 300, cost: 0.4, count: 1 },
        { date: "2026-05-02", provider: "anthropic", model: "b", tokens: 100, cost: 0.6, count: 1 },
      ]);
      const { root } = await mountChart(daily, metric, "by-provider", series);
      expect(texts(root, ".daily-chart-legend li")).toEqual(legend);
    },
  );

  it("keeps the segments of providers while their values, colours and order change", async () => {
    const date = "2026-05-01";
    const providers = (tokens: number[]) =>
      buildProviderSeries(
        tokens.map((value, index) => ({
          date,
          provider: `provider-${index}`,
          model: "model",
          tokens: value,
          cost: 0,
          count: 1,
        })),
      );
    const { root, set } = await mountChart(
      [usageDay(date, 400)],
      "tokens",
      "by-provider",
      providers([300, 100]),
    );
    const parts = () => all(root, ".daily-bar .cost-segment");
    const [first, second] = parts();
    expect(first?.style.flexGrow).toBe("300");
    await set({ providers: providers([100, 300]) });
    expect(parts()).toHaveLength(2);
    expect(parts()[0]).toBe(second);
    expect(parts()[1]).toBe(first);
    expect(first?.style.flexGrow).toBe("100");
    expect(first?.style.background).toBe("var(--chart-series-2)");
    expect(second?.style.background).toBe("var(--chart-series-1)");
  });

  it("keeps usage without a provider in the total of its day", async () => {
    const series = buildProviderSeries([
      { date: "2026-05-01", provider: "openai", model: "a", tokens: 100, cost: 0, count: 1 },
    ]);
    const { root, bars } = await mountChart(
      [usageDay("2026-05-01", 400), usageDay("2026-05-02", 200)],
      "tokens",
      "by-provider",
      series,
    );
    expect(bars().map(height)).toEqual(["80%", "40%"]);
    expect(texts(root, ".daily-chart-legend li")).toEqual(["Other 83%", "OpenAI 17%"]);
    expect(segments(bars()[1]!)).toEqual([{ grow: "200", background: "var(--muted-strong)" }]);
  });

  it("shows a range without cost as zero, and no legend for a single series", async () => {
    const { root } = await mountChart([usageDay("2026-05-01", 10)], "cost");
    expect(texts(root, ".daily-chart-scale span")).toEqual(["$0.00", "$0.00", "$0.00"]);
    expect(root.querySelector(".daily-chart-legend")).toBeNull();
  });

  it("tells days without usage from days that are not loaded", async () => {
    const { root, bars, set } = await mountChart([usageDay("2026-05-02", 10)], "tokens");
    const range = { startDate: "2026-05-01", endDate: "2026-05-03", complete: false };
    await set({ range });
    const pending = () => bars().map((bar) => bar.classList.contains("daily-bar-wrapper--pending"));
    expect(pending()).toEqual([true, false, true]);
    expect(bars()[0]!.getAttribute("aria-label")).not.toContain("0 tokens");
    await set({ range: { ...range, complete: true } });
    expect(pending()).toEqual([false, false, false]);
    expect(bars()[0]!.getAttribute("aria-label")).toContain("0 tokens");
    expect(root.querySelector(".usage-empty-block")).toBeNull();
  });
});

it("shows the days of a range that is too long for a calendar in their order", () => {
  const { days, pending } = chartCalendar([usageDay("2026-01-02", 1), usageDay("2024-01-01", 2)], {
    startDate: "1970-01-01",
    endDate: "2026-01-02",
    complete: false,
  });
  expect(days.map((day) => day.date)).toEqual(["2024-01-01", "2026-01-02"]);
  expect(pending.size).toBe(0);
});

it("rounds the scale up and gives its labels enough decimals", () => {
  expect([0, 1, 3, 0.3, 10, 11, 60].map(niceCeiling)).toEqual([0, 1, 5, 0.5, 10, 20, 100]);
  expect([formatAxisCost(2.5, 5), formatAxisCost(0, 0), formatAxisCost(25, 50)]).toEqual([
    "$2.50",
    "$0.00",
    "$25",
  ]);
});
