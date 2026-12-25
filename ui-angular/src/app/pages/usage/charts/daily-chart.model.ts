import { createEmptyCostUsageTotals } from "@openclaw-src/infra/session-cost-usage-totals.ts";
import { formatUsd } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { type ProviderSeries, UNASSIGNED_SERIES_COLOR } from "@ui/pages/usage/provider-series.ts";
import type { CostDailyEntry, UsageDisplayState } from "@ui/pages/usage/usage-state-types.ts";
import { TOKEN_CATEGORIES } from "./token-categories";

export type UsageMetric = UsageDisplayState["chartMode"];
export type DailyBreakdown = UsageDisplayState["dailyChartMode"];

export type UsageChartRange = {
  readonly startDate: string;
  readonly endDate: string;
  /** False while a day without usage may simply not be loaded. */
  readonly complete: boolean;
};

export type ChartSeries = {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly values: readonly number[];
};

const DAY_MS = 86_400_000;
const MAX_CALENDAR_DAYS = 366;
/** A rest below this share of the day is rounding, not usage without a provider. */
const ROUNDING_SHARE = 0.001;

/** One entry for each day of the range, and the days whose usage is not known yet. */
export function chartCalendar(
  daily: readonly CostDailyEntry[],
  range: UsageChartRange,
): { readonly days: readonly CostDailyEntry[]; readonly pending: ReadonlySet<string> } {
  const start = Date.parse(range.startDate);
  const count = (Date.parse(range.endDate) - start) / DAY_MS + 1;
  if (!Number.isInteger(count) || count < 1 || count > MAX_CALENDAR_DAYS) {
    return { days: daily.toSorted((a, b) => a.date.localeCompare(b.date)), pending: new Set() };
  }
  const recorded = new Map(daily.map((day) => [day.date, day]));
  const pending = new Set<string>();
  const days = Array.from({ length: count }, (_, index) => {
    const date = new Date(start + index * DAY_MS).toISOString().slice(0, 10);
    const day = recorded.get(date);
    if (!day && !range.complete) {
      pending.add(date);
    }
    return day ?? { ...createEmptyCostUsageTotals(), date };
  });
  return { days, pending };
}

export function dayValue(day: CostDailyEntry | undefined, metric: UsageMetric): number {
  return (metric === "tokens" ? day?.totalTokens : day?.totalCost) ?? 0;
}

export function chartSeries(options: {
  days: readonly CostDailyEntry[];
  metric: UsageMetric;
  breakdown: DailyBreakdown;
  providers: readonly ProviderSeries[];
  providerLabel: (id: string) => string;
}): ChartSeries[] {
  const { days, metric, breakdown } = options;
  const tokens = metric === "tokens";
  if (breakdown === "by-type") {
    return TOKEN_CATEGORIES.map(({ key, costKey, labelKey, color }) => ({
      id: key,
      label: t(labelKey),
      color,
      values: days.map((day) => (tokens ? day[key] : (day[costKey] ?? 0))),
    }));
  }
  if (breakdown === "by-provider") {
    const providers: ChartSeries[] = options.providers
      .map((provider) => ({
        id: provider.id,
        label: options.providerLabel(provider.id),
        color: provider.color,
        values: days.map((day) => {
          const value = provider.byDate.get(day.date);
          return (tokens ? value?.tokens : value?.cost) ?? 0;
        }),
      }))
      .filter((entry) => entry.values.some((value) => value > 0));
    const other = days.map((day, index) => {
      const total = dayValue(day, metric);
      const rest = total - providers.reduce((sum, entry) => sum + (entry.values[index] ?? 0), 0);
      return rest > total * ROUNDING_SHARE ? rest : 0;
    });
    if (other.some((value) => value > 0)) {
      providers.push({
        id: "other",
        label: t("usage.daily.other"),
        color: UNASSIGNED_SERIES_COLOR,
        values: other,
      });
    }
    return providers;
  }
  return [
    {
      id: "total",
      label: t(tokens ? "usage.metrics.tokens" : "usage.metrics.cost"),
      color: "var(--accent)",
      values: days.map((day) => dayValue(day, metric)),
    },
  ];
}

/** The next 1, 2 or 5 times a power of ten, for the top of the scale. */
export function niceCeiling(value: number): number {
  if (value <= 0) {
    return 0;
  }
  const step = 10 ** Math.floor(Math.log10(value));
  return ([1, 2, 5, 10].find((factor) => factor * step >= value * (1 - 1e-9)) ?? 10) * step;
}

/** As many decimals as it takes to tell the three labels of the scale apart. */
export function formatAxisCost(value: number, scale: number): string {
  const digits =
    scale >= 10 ? 0 : scale > 0 ? Math.min(8, Math.max(2, Math.ceil(-Math.log10(scale / 2)))) : 2;
  return formatUsd(value, digits);
}
