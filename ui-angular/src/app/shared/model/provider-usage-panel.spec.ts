import { Component, signal } from "@angular/core";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Page, renderPage } from "../floating/testing/fixture";
import type { CostHistory } from "./provider-usage-facts";
import { type ProviderUsageDetails, ProviderUsagePanel } from "./provider-usage-panel";

@Component({
  imports: [ProviderUsagePanel],
  template: `<app-provider-usage [usage]="usage()" [compact]="compact()" />`,
})
class Host {
  readonly usage = signal<ProviderUsageDetails>({ windows: [] });
  readonly compact = signal(false);
}

type Day = CostHistory["daily"][number];
const spent = (date: string, amount: number, more: Partial<Day> = {}): Day => ({
  date,
  amount,
  inputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  ...more,
});
const today = () => new Date().toISOString().slice(0, 10);
const history = (daily: Day[], more: Partial<CostHistory> = {}): CostHistory => ({
  unit: "USD",
  periodDays: 30,
  daily,
  models: [],
  categories: [],
  ...more,
});

let page: Page<Host>;
const all = (selector: string) => [...page.root.querySelectorAll<HTMLElement>(selector)];
const texts = (selector: string) => all(selector).map((element) => element.textContent.trim());
const rows = () => {
  const values = texts(".provider-usage__row-value");
  return texts(".provider-usage__row-label").map((label, index) => [label, values[index]]);
};

async function show(usage: ProviderUsageDetails, compact = false): Promise<void> {
  page.host.usage.set(usage);
  page.host.compact.set(compact);
  await page.settle();
}

describe("ProviderUsagePanel", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });
  afterEach(() => {
    page.fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps its elements when a new reading arrives", async () => {
    const first: ProviderUsageDetails = {
      windows: [
        { label: "5h", groupLabel: "Account A", usedPercent: 25 },
        { label: "5h", groupLabel: "Account A", usedPercent: 30 },
        { label: "5h", groupLabel: "Account B", usedPercent: 40 },
      ],
      billing: [
        { type: "balance", amount: 12, unit: "credits" },
        { type: "balance", amount: 8, unit: "credits" },
      ],
      costHistory: history([spent(today(), 2)]),
    };
    await show(first);
    const elements = () =>
      all(".provider-usage__group, .provider-usage__window, .provider-usage__row-value");
    const before = elements();
    expect(before).toHaveLength(10);
    const next = structuredClone(first);
    next.windows[0]!.usedPercent = 90;
    next.billing![0] = { type: "balance", amount: 14, unit: "credits" };
    next.costHistory!.daily[0]!.amount = 4;
    await show(next);
    expect(elements()).toEqual(before);
    expect(all('[role="meter"]')[0]!.getAttribute("aria-valuenow")).toBe("10");
    expect(all(".provider-usage__window")[0]!.dataset["tone"]).toBe("error");
    expect(rows()).toEqual([
      ["Balance", "14 credits"],
      ["Balance", "8 credits"],
      ["Today", "$4.00"],
      ["7 days", "$4.00"],
      ["30 days", "$4.00"],
    ]);
  });

  it("groups the limits, the shortest ones first, and says what is left", async () => {
    await show({
      windows: [
        { label: "Weekly", groupLabel: "Account A", usedPercent: 92 },
        { label: "5h", groupLabel: "Account A", usedPercent: 25 },
        { label: "Monthly", groupLabel: "Account B", usedPercent: 80 },
      ],
      summary: "Provider summary",
    });
    const meters = all('[role="meter"]');
    expect(
      meters.map((meter) => [
        meter.getAttribute("aria-label"),
        meter.getAttribute("aria-valuenow"),
        meter.getAttribute("aria-valuetext"),
        meter.closest<HTMLElement>(".provider-usage__window")!.dataset["tone"],
        meter.querySelector("span")!.style.width,
      ]),
    ).toEqual([
      ["5h", "75", "75% left", undefined, "75%"],
      ["Weekly", "8", "8% left", "error", "8%"],
      ["Monthly", "20", "20% left", "warning", "20%"],
    ]);
    expect(texts(".provider-usage__note")).toEqual(["Account A", "Account B", "Provider summary"]);
    expect(all('[role="group"]').map((group) => group.getAttribute("aria-label"))).toEqual([
      "Account A",
      "Account B",
    ]);
  });

  it("says when a limit starts again, and what went wrong", async () => {
    await show({
      windows: [
        { label: "Premium", usedPercent: 100, resetAt: Date.now() + 3 * 3_600_000 },
        { label: "Chat", usedPercent: 0 },
      ],
      error: "HTTP 403",
    });
    expect(texts(".provider-usage__value")).toEqual(["0% left", "100% left"]);
    expect(texts(".provider-usage__detail")).toEqual([
      expect.stringMatching(/^Resets .+ · in 3h$/u),
    ]);
    expect(texts(".provider-usage__error")).toEqual(["HTTP 403"]);
  });

  it("shows only the total and the trend of a cost when it is compact", async () => {
    await show(
      {
        windows: [],
        billing: [{ type: "balance", label: "Credits", amount: 4, unit: "USD" }],
        costHistory: history([spent(today(), 2)], {
          models: [{ ...spent(today(), 2), name: "gpt-5.5" }],
        }),
      },
      true,
    );
    expect(all(".provider-usage__rows")).toHaveLength(0);
    expect(texts(".provider-usage__label")).toEqual(["Credits", "30 days"]);
    expect(texts(".provider-usage__value")).toEqual(["$4.00", "$2.00"]);
    expect(texts(".provider-usage__detail")).toEqual(["Today $2.00 · 7 days $2.00"]);
    expect(all("app-step-sparkline")).toHaveLength(1);
    expect(page.root.textContent).not.toContain("gpt-5.5");
  });

  it.each([
    { unit: " usd ", amount: "$12.50" },
    { unit: "jPy", amount: "¥13" },
    { unit: "Credits", amount: "12.5 Credits" },
  ])("breaks down a cost in $unit", async ({ unit, amount }) => {
    const used = { requests: 42, inputTokens: 1_000, cacheReadTokens: 400, outputTokens: 250 };
    await show({
      windows: [],
      billing: [{ type: "budget", used: 2.5, limit: 10, unit: "USD" }],
      costHistory: history(
        [
          spent(today(), 12.5, used),
          spent("2026-01-01", 0, { requests: 1, inputTokens: 50, outputTokens: 10 }),
        ],
        {
          unit,
          models: [{ ...spent(today(), 12.5), ...used, totalTokens: 1_250, name: "gpt-5.5" }],
          categories: [{ name: "Responses", amount: 12.5 }],
        },
      ),
    });
    expect(rows()).toEqual([
      ["Budget", "$2.50 / $10.00"],
      ["Today", amount],
      ["7 days", amount],
      ["30 days", amount],
      ["Top models", "gpt-5.5 1.3k"],
      ["Cost categories", `Responses ${amount}`],
    ]);
    const trend = page.get(".provider-usage__trend");
    expect(trend.querySelector('[role="img"]')!.getAttribute("aria-label")).toBe(
      "Daily provider cost",
    );
    expect(trend.textContent.trim()).toBe("43 requests · 1.1k input · 400 cache · 260 output");
  });

  it("does not change a reading with amounts that make no sense", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-07T12:00:00Z"));
    const usage = {
      windows: [],
      costHistory: history(
        [
          spent(today(), 2, { cacheReadTokens: 2 ** 53 }),
          spent(today(), Number.NaN, { cacheReadTokens: 1, cacheWriteTokens: -(2 ** 53) }),
          spent(today(), -0),
        ],
        { unit: "credits" },
      ),
    };
    const before = structuredClone(usage);
    await show(usage);
    expect(page.get("path").getAttribute("d")).toBe("M0 3.0 H40.0 V27.0 H80.0 V27.0 H120.0");
    expect(rows().map(([, value]) => value)).toEqual(["NaN credits", "NaN credits", "NaN credits"]);
    expect(page.get(".provider-usage__trend").textContent).toContain("0 cache");
    expect(usage).toEqual(before);
  });

  it("writes amounts, counts and dates in the language of the page", async () => {
    vi.spyOn(i18n, "getLocale").mockReturnValue("de");
    const resetAt = Date.now() + 86_400_000;
    await show({
      windows: [{ label: "5h", usedPercent: 20, resetAt }],
      billing: [
        { type: "balance", unit: "credits", amount: 1234.5 },
        { type: "balance", unit: "USD", amount: 1234.5 },
      ],
      costHistory: history([spent("2026-01-01", 1234.5, { requests: 12_345 })]),
    });
    const text = page.root.textContent;
    const number = (value: number, options?: Intl.NumberFormatOptions) =>
      new Intl.NumberFormat("de", options).format(value);
    expect(text).toContain(`${number(1234.5, { maximumFractionDigits: 2 })} credits`);
    expect(text).toContain(number(1234.5, { style: "currency", currency: "USD" }));
    expect(text).toContain(number(12_345));
    expect(text).toContain(
      new Intl.DateTimeFormat("de", { month: "short", day: "numeric" }).format(resetAt),
    );
  });
});
