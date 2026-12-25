import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type {
  SessionUsageTimePoint,
  SessionUsageTimeSeries,
} from "@openclaw-src/shared/session-usage-timeseries-types.ts";
import { createMsFormatter } from "@ui/lib/reactive/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { prepareUsageDateRange } from "@ui/pages/usage/helpers.ts";
import { formatPartialCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type {
  UsageDetailPresentation,
  UsageSessionEntry,
} from "@ui/pages/usage/usage-state-types.ts";
import { TOKEN_CATEGORIES } from "./token-categories";

/** The view box of the bars. The browser stretches it over the plot. */
export const TIME_SERIES_FRAME = { width: 366, height: 78 } as const;

const BAR_RATIO = 0.75;
const MAX_BAR_WIDTH = 8;
const SUMMED = ["input", "output", "cacheRead", "cacheWrite", "totalTokens"] as const;

export type UsageDateRange = ReturnType<typeof prepareUsageDateRange>;

export type IntervalTotals = Record<(typeof SUMMED)[number], number> & {
  readonly cost: number;
  readonly costPartial: boolean;
};

export type TimeSeriesBar = {
  readonly x: number;
  readonly width: number;
  readonly label: string;
  /** Outside of the selected part. */
  readonly dimmed: boolean;
  readonly segments: readonly {
    readonly className: string;
    readonly y: number;
    readonly height: number;
  }[];
};

export type TimeSeriesChart = {
  readonly series: SessionUsageTimeSeries;
  readonly points: readonly SessionUsageTimePoint[];
  readonly bars: readonly TimeSeriesBar[];
  readonly maxLabel: string;
  readonly first: number;
  readonly last: number;
  /** The selected part, or everything. As times and as positions of its edges. */
  readonly from: number;
  readonly to: number;
  readonly fromX: number;
  readonly toX: number;
  readonly selection: { readonly start: number; readonly end: number } | null;
  readonly totals: IntervalTotals;
  readonly formatAxis: (timestamp: number) => string;
  readonly formatFull: (timestamp: number) => string;
};

export type TimeSeriesView = {
  readonly chart: TimeSeriesChart | null;
  /** Why there is no chart. Null when it failed, which the status says. */
  readonly emptyKey: string | null;
  /** The usage of the selected part, for the rest of the session details. */
  readonly interval: NonNullable<UsageSessionEntry["usage"]> | null;
  readonly intervalCostPartial: boolean;
};

function sum(points: readonly SessionUsageTimePoint[]): IntervalTotals {
  const totals = {
    input: 0,
    output: 0,
    cacheRead: 0,
    cacheWrite: 0,
    totalTokens: 0,
    cost: 0,
    costPartial: false,
  };
  for (const point of points) {
    for (const key of SUMMED) {
      totals[key] += point[key];
    }
    totals.cost += point.cost;
    totals.costPartial ||= point.costPartial === true;
  }
  return totals;
}

export function timeSeriesView(options: {
  series: SessionUsageTimeSeries | null;
  failed: boolean;
  presentation: UsageDetailPresentation;
  range: UsageDateRange;
  usage: UsageSessionEntry["usage"];
}): TimeSeriesView {
  const { series, usage, presentation, range } = options;
  const { timeSeriesCursorStart: cursorStart, timeSeriesCursorEnd: cursorEnd } = presentation;
  const { matches } = range;
  const all = series?.points ?? [];
  const points = matches ? all.filter((point) => matches(point.timestamp)) : all;

  const selected = cursorStart !== null && cursorEnd !== null;
  const from = selected ? Math.min(cursorStart, cursorEnd) : 0;
  const to = selected ? Math.max(cursorStart, cursorEnd) : Infinity;
  const firstAt = selected ? points.findIndex((point) => point.timestamp >= from) : 0;
  const start = firstAt === -1 ? points.length : firstAt;
  const nextAt = selected ? points.findIndex((point) => point.timestamp > to) : -1;
  const end = nextAt === -1 ? points.length : nextAt;

  const inside = points.slice(start, end);
  const totals = sum(inside);
  const [first, last] = [inside[0], inside.at(-1)];
  const { cost, costPartial, ...tokens } = totals;
  const interval =
    selected && usage && first && last
      ? {
          ...usage,
          ...tokens,
          totalCost: cost,
          durationMs: last.timestamp - first.timestamp,
          firstActivity: first.timestamp,
          lastActivity: last.timestamp,
          messageCounts: undefined,
        }
      : null;
  const without = (emptyKey: string | null): TimeSeriesView => ({
    chart: null,
    emptyKey,
    interval,
    intervalCostPartial: costPartial,
  });
  if (options.failed) {
    return without(null);
  }
  if (!series || series.points.length < 2) {
    return without("usage.details.noTimeline");
  }
  const [rangeFirst, rangeLast] = [points[0], points.at(-1)];
  if (points.length < 2 || !rangeFirst || !rangeLast) {
    return without("usage.details.noDataInRange");
  }

  const cumulative = presentation.timeSeriesMode === "cumulative";
  const byType = !cumulative && presentation.timeSeriesBreakdownMode === "by-type";
  // Only of the days in view, like the bars.
  let runningTokens = 0;
  let runningCost = 0;
  let runningCostPartial = false;
  const values = points.map((point) => {
    runningTokens += point.totalTokens;
    runningCost += point.cost;
    runningCostPartial ||= point.costPartial === true;
    return cumulative
      ? { tokens: runningTokens, cost: runningCost, costPartial: runningCostPartial }
      : {
          tokens: byType
            ? TOKEN_CATEGORIES.reduce((total, { key }) => total + point[key], 0)
            : point.totalTokens,
          cost: point.cost,
          costPartial: point.costPartial === true,
        };
  });
  const max = Math.max(1, ...values.map((value) => value.tokens));

  const zone: Intl.DateTimeFormatOptions = range.timeZone === "utc" ? { timeZone: "UTC" } : {};
  const time = { hour: "2-digit", minute: "2-digit", ...zone } as const;
  const formatFull = createMsFormatter({ month: "short", day: "numeric", ...time }, "");
  const formatAxis = createMsFormatter(time, "");
  const unit = normalizeLowercaseStringOrEmpty(t("usage.metrics.tokens"));

  const frame = TIME_SERIES_FRAME;
  const slot = frame.width / points.length;
  const width = Math.min(MAX_BAR_WIDTH, Math.max(1, slot * BAR_RATIO));
  const x = (index: number) => index * slot;
  const bars = points.map((point, index): TimeSeriesBar => {
    const value = values[index] ?? { tokens: 0, cost: 0, costPartial: false };
    const height = (value.tokens / max) * frame.height;
    let y: number = frame.height;
    return {
      x: x(index),
      width,
      dimmed: selected && (index < start || index >= end),
      label: [
        formatFull(point.timestamp),
        `${formatUsageTokens(value.tokens)} ${unit}`,
        ...(value.costPartial ? [formatPartialCost(value.cost, true)] : []),
        ...(byType
          ? TOKEN_CATEGORIES.map(({ key, short }) => `${short} ${formatUsageTokens(point[key])}`)
          : []),
      ].join(" · "),
      segments: byType
        ? TOKEN_CATEGORIES.flatMap(({ key, className }) => {
            if (point[key] <= 0 || value.tokens <= 0) {
              return [];
            }
            const part = height * (point[key] / value.tokens);
            y -= part;
            return [{ className, y, height: part }];
          })
        : [{ className: "", y: frame.height - height, height }],
    };
  });
  const clamp = (timestamp: number) =>
    Math.max(rangeFirst.timestamp, Math.min(rangeLast.timestamp, timestamp));
  return {
    chart: {
      series,
      points,
      bars,
      maxLabel: formatUsageTokens(max),
      first: rangeFirst.timestamp,
      last: rangeLast.timestamp,
      from: clamp(from),
      to: clamp(to),
      fromX: x(start),
      toX: Math.max(0, x(end - 1) + width),
      selection: selected ? { start: start + 1, end } : null,
      totals,
      formatAxis,
      formatFull,
    },
    emptyKey: null,
    interval,
    intervalCostPartial: costPartial,
  };
}
