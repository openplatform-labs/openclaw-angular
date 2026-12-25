import type { UsageWindow } from "@openclaw-src/infra/provider-usage.types.ts";
import { formatCompactTokenCount } from "@ui/lib/format.ts";
import { resetText } from "@ui/lib/provider-usage-format.ts";
import { formatNumber } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  type ProviderUsageDetails,
  remainingPercent,
  remainingTone,
} from "../../pages/model-providers/state/status-presentation";

type BillingEntry = NonNullable<ProviderUsageDetails["billing"]>[number];
export type CostHistory = NonNullable<ProviderUsageDetails["costHistory"]>;

/** A label and its value. */
export type UsageRow = { readonly label: string; readonly value: string };
export type UsageLimit = UsageRow & {
  /** Percent that is left. */
  readonly remaining: number;
  readonly tone: "warning" | "error" | null;
  readonly resets: string | null;
};
export type UsageLimitGroup = { readonly label: string; readonly limits: readonly UsageLimit[] };

const CURRENCIES = new Set(["USD", "EUR", "GBP", "CNY", "JPY"]);
const DAY_MS = 86_400_000;

function amountFormat(unit: string): (amount: number) => string {
  const currency = unit.trim().toUpperCase();
  return CURRENCIES.has(currency)
    ? (amount) =>
        formatNumber(amount, {
          style: "currency",
          currency,
          maximumFractionDigits: currency === "JPY" ? 0 : 2,
        })
    : (amount) => `${formatNumber(amount, { maximumFractionDigits: 2 })} ${unit}`;
}

/** Limits of hours come before those of a week and the others. */
function windowRank(label: string): number {
  if (/\b\d+(?:m|h)\b/iu.test(label) && !/\b168h\b/iu.test(label)) {
    return 0;
  }
  return /\b(?:week|168h)\b/iu.test(label) ? 1 : 2;
}

function usageLimit(window: UsageWindow): UsageLimit {
  const remaining = remainingPercent(window);
  const { date, relative } = resetText(window);
  return {
    label: window.label,
    value: t("usage.providerUsage.remaining", { percent: String(remaining) }),
    remaining,
    tone: remainingTone(window),
    resets: date ? t("usage.providerUsage.resets", { date: `${date} · ${relative}` }) : null,
  };
}

export function usageLimitGroups(windows: readonly UsageWindow[]): UsageLimitGroup[] {
  const groups = new Map<string, UsageWindow[]>();
  for (const window of windows) {
    const label = window.groupLabel ?? "";
    const group = groups.get(label);
    if (group) {
      group.push(window);
    } else {
      groups.set(label, [window]);
    }
  }
  return [...groups].map(([label, group]) => ({
    label,
    limits: group
      .toSorted((left, right) => windowRank(left.label) - windowRank(right.label))
      .map(usageLimit),
  }));
}

export function billingRow(entry: BillingEntry): UsageRow {
  const format = amountFormat(entry.unit);
  return {
    label: entry.label ?? t(`usage.providerUsage.${entry.type}`),
    value:
      entry.type === "budget"
        ? `${format(entry.used)} / ${format(entry.limit)}`
        : format(entry.amount),
  };
}

/** The cost of the last days in UTC, today included. */
function recentAmount(history: CostHistory, days: number): number {
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const first = today - (days - 1) * DAY_MS;
  return history.daily.reduce((total, day) => {
    const time = Date.parse(`${day.date}T00:00:00Z`);
    return time >= first && time <= today ? total + day.amount : total;
  }, 0);
}

const sum = (history: CostHistory, read: (day: CostHistory["daily"][number]) => number) =>
  history.daily.reduce((total, day) => total + read(day), 0);

function costTotals(history: CostHistory) {
  const format = amountFormat(history.unit);
  return {
    format,
    today: { label: t("usage.providerUsage.today"), value: format(recentAmount(history, 1)) },
    week: { label: t("usage.providerUsage.last7Days"), value: format(recentAmount(history, 7)) },
    period: {
      label: t("usage.providerUsage.lastDays", { count: String(history.periodDays) }),
      value: format(sum(history, (day) => day.amount)),
    },
  };
}

export function costFact(history: CostHistory): UsageRow & { readonly detail: string } {
  const { today, week, period } = costTotals(history);
  return {
    ...period,
    detail: [history.periodDays > 1 && today, history.periodDays > 7 && week]
      .filter((row) => row !== false)
      .map((row) => `${row.label} ${row.value}`)
      .join(" · "),
  };
}

export function costRows(history: CostHistory): UsageRow[] {
  const { format, today, week, period } = costTotals(history);
  const lists = [
    {
      label: t("usage.providerUsage.topModels"),
      entries: history.models.map(
        ({ name, totalTokens }) => `${name} ${formatCompactTokenCount(totalTokens)}`,
      ),
    },
    {
      label: t("usage.providerUsage.costCategories"),
      entries: history.categories.map(({ name, amount }) => `${name} ${format(amount)}`),
    },
  ];
  return [
    today,
    week,
    period,
    ...lists
      .filter(({ entries }) => entries.length > 0)
      .map(({ label, entries }) => ({ label, value: entries.slice(0, 3).join(", ") })),
  ];
}

export function costTokens(history: CostHistory): string {
  const requests = sum(history, (day) => day.requests ?? 0);
  const tokens = {
    inputTokens: sum(history, (day) => day.inputTokens),
    cacheTokens:
      sum(history, (day) => day.cacheReadTokens) + sum(history, (day) => day.cacheWriteTokens),
    outputTokens: sum(history, (day) => day.outputTokens),
  };
  return [
    ...(requests > 0 ? [t("usage.providerUsage.requests", { count: formatNumber(requests) })] : []),
    ...Object.entries(tokens).map(([key, count]) =>
      t(`usage.providerUsage.${key}`, { count: formatCompactTokenCount(count) }),
    ),
  ].join(" · ");
}
