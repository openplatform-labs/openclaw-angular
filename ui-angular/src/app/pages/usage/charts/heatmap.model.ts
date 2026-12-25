import type { CostDailyEntry } from "@ui/pages/usage/usage-state-types.ts";

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

export type HeatmapCell = {
  readonly date: string;
  readonly tokens: number;
  readonly level: HeatmapLevel;
  /** Week, counted from the start of the range. */
  readonly column: number;
  /** Day of the week, Sunday first. */
  readonly row: number;
};

export type Heatmap = {
  readonly cells: readonly HeatmapCell[];
  /** For each week the first day of a month that begins in it, otherwise null. */
  readonly months: readonly (number | null)[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 52 * 7;
/** The daily chart shows a shorter range better. */
const MIN_DAYS = 63;

const utcNoon = (date: string) => new Date(`${date}T12:00:00Z`).getTime();

export function heatmapFits(startDate: string, endDate: string): boolean {
  return (Date.parse(endDate) - Date.parse(startDate)) / DAY_MS + 1 >= MIN_DAYS;
}

/** The limits between the quarters of the days with usage. */
function levelThresholds(values: readonly number[]): readonly number[] {
  const sorted = values.toSorted((a, b) => a - b);
  return [0.25, 0.5, 0.75].map(
    (ratio) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))] ?? 0,
  );
}

function levelFor(tokens: number, thresholds: readonly number[]): HeatmapLevel {
  if (tokens <= 0) {
    return 0;
  }
  const quarter = thresholds.findIndex((limit) => tokens < limit);
  return quarter === -1 ? 4 : ((quarter + 1) as HeatmapLevel);
}

/** The last 52 weeks of the range, a column for each week. */
export function buildHeatmap(
  daily: readonly CostDailyEntry[],
  startDate: string,
  endDate: string,
): Heatmap {
  const endMs = utcNoon(endDate);
  const startMs = Math.max(utcNoon(startDate), endMs - (MAX_DAYS - 1) * DAY_MS);
  const tokensByDate = new Map(daily.map((entry) => [entry.date, entry.totalTokens]));
  const thresholds = levelThresholds(
    daily
      .filter(({ date, totalTokens }) => {
        const dayMs = utcNoon(date);
        return totalTokens > 0 && dayMs >= startMs && dayMs <= endMs;
      })
      .map((entry) => entry.totalTokens),
  );
  const cells: HeatmapCell[] = [];
  const months: (number | null)[] = [];
  let previousMonth = -1;
  const gridStartMs = startMs - new Date(startMs).getUTCDay() * DAY_MS;
  for (let weekMs = gridStartMs; weekMs <= endMs; weekMs += 7 * DAY_MS) {
    const column = months.length;
    for (let row = 0; row < 7; row += 1) {
      const dayMs = weekMs + row * DAY_MS;
      if (dayMs >= startMs && dayMs <= endMs) {
        const date = new Date(dayMs).toISOString().slice(0, 10);
        const tokens = tokensByDate.get(date) ?? 0;
        cells.push({ date, tokens, level: levelFor(tokens, thresholds), column, row });
      }
    }
    const firstMs = Math.max(weekMs, startMs);
    const month = new Date(firstMs).getUTCMonth();
    months.push(month === previousMonth ? null : firstMs);
    previousMonth = month;
  }
  return { cells, months };
}
