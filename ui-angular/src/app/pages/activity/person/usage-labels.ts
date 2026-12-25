import { translateActive } from "@ui/i18n/lib/translate.ts";
import { formatCompactTokenCount } from "@ui/lib/format.ts";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import type { PersonUsage } from "@ui/pages/activity/person-usage.ts";

/** A tick of the axis; `x` is a fraction of its width. */
export type AxisLabel = { readonly x: number; readonly text: string };

/** `date` is a local calendar day, `2026-02-01`. */
export function formatDay(date: string, options: Intl.DateTimeFormatOptions): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Intl.DateTimeFormat(getLocale(), options).format(new Date(year, month - 1, day));
}

function ticks(dates: readonly string[], phone: boolean): AxisLabel[] {
  const count = dates.length;
  const x = (index: number) => index / (count - 1);
  const today = { x: 1, text: t("activityFeed.today") };
  if (count <= 7) {
    return dates.map((date, index) =>
      index === count - 1 ? today : { x: x(index), text: formatDay(date, { weekday: "short" }) },
    );
  }
  const labels = [today];
  const add = (index: number, options: Intl.DateTimeFormatOptions) =>
    labels.push({ x: x(index), text: formatDay(dates[index] ?? "", options) });
  if (count <= 15) {
    const step = phone ? 4 : 2;
    for (let index = count - 1 - step; index >= 0; index -= step) {
      add(index, { month: "short", day: "numeric" });
    }
  } else if (count <= 30) {
    for (let index = count - 8; index >= 2; index -= 7) {
      add(index, { month: "short", day: "numeric" });
    }
  } else {
    for (let index = count - 2; index > 3; index -= 1) {
      if (dates[index]?.endsWith("-01") && count - 1 - index > (phone ? 12 : 6)) {
        add(index, { month: "short" });
      }
    }
  }
  return labels.toSorted((a, b) => a.x - b.x);
}

/** The days below the curve. When the person joined in this period, that day comes first. */
export function usageAxisLabels(usage: PersonUsage, phone: boolean): AxisLabel[] {
  const labels = ticks(
    usage.days.map((day) => day.date),
    phone,
  );
  if (usage.joinedDate === null) {
    return labels;
  }
  const date = formatDay(usage.joinedDate, { month: "short", day: "numeric" });
  const start = {
    x: 0,
    text: translateActive("activity.profile.joinedAxis")
      ? t("activity.profile.joinedAxis", { date })
      : t("activity.profile.joined", { date }),
  };
  return usage.days.length === 1 ? [start] : [start, ...labels.filter((label) => label.x > 0)];
}

export function sessionCountLabel(count: number): string {
  return t(count === 1 ? "activity.profile.sessionOne" : "activity.profile.sessions", {
    count: count.toLocaleString(getLocale()),
  });
}

export function tokenCountLabel(tokens: number): string {
  return t("activity.profile.tokens", { count: formatCompactTokenCount(tokens) });
}

export type SummaryPart = { readonly text: string; readonly strong: boolean };

/** One sentence with both numbers in bold, whatever their order in the language. */
export function usageSummary(usage: PersonUsage, days: number, collapsed: boolean): SummaryPart[] {
  const tokens = tokenCountLabel(usage.tokens);
  const sessions = sessionCountLabel(usage.sessions);
  const joined = collapsed ? usage.joinedDate : null;
  let rest =
    joined === null
      ? t("activity.profile.usageInPeriod", { tokens, sessions, days: String(days) })
      : t("activity.profile.usageSince", {
          tokens,
          sessions,
          date: formatDay(joined, { month: "short", day: "numeric" }),
        });
  const parts: SummaryPart[] = [];
  for (const value of [tokens, sessions].toSorted((a, b) => rest.indexOf(a) - rest.indexOf(b))) {
    const at = rest.indexOf(value);
    if (at < 0) {
      continue;
    }
    parts.push({ text: rest.slice(0, at), strong: false }, { text: value, strong: true });
    rest = rest.slice(at + value.length);
  }
  parts.push({ text: rest, strong: false });
  return parts.filter((part) => part.text);
}
