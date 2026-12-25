import { foldSearchCase } from "@openclaw-src/shared/search-case.ts";
import { LOG_LEVELS, type LogEntry, type LogLevel } from "@ui/pages/logs/log-lines.ts";

export const LOG_BUFFER_LIMIT = 2_000;

/** Ids are consecutive within the buffer and are never reused. */
export type LogRow = LogEntry & { readonly id: number };

export type LogLevelFilters = Readonly<Record<LogLevel, boolean>>;

/** Adds rows and drops the oldest ones above the limit. */
export function retainLogRows(
  rows: readonly LogRow[],
  added: readonly LogRow[],
): { rows: readonly LogRow[]; evicted: boolean } {
  if (added.length === 0) {
    return { rows, evicted: false };
  }
  const all = [...rows, ...added];
  const evicted = all.length > LOG_BUFFER_LIMIT;
  return { rows: evicted ? all.slice(-LOG_BUFFER_LIMIT) : all, evicted };
}

export type LogFilter = Readonly<{
  /** Normalized search text. */
  needle: string;
  levels: LogLevelFilters;
  /** Equal for filters that select the same rows. */
  key: string;
  active: boolean;
}>;

export type FilteredLogRows = Readonly<{
  filterKey: string;
  rows: readonly LogRow[];
  /** Id after the newest row that was examined. */
  nextId: number;
}>;

const searchKey = (value: string) => foldSearchCase(value).normalize("NFC");

export function createLogFilter(text: string, levels: LogLevelFilters): LogFilter {
  const needle = searchKey(text.trim());
  const enabled = LOG_LEVELS.filter((level) => levels[level]);
  return {
    needle,
    levels,
    key: `${enabled.join(",")}|${needle}`,
    active: needle !== "" || enabled.length < LOG_LEVELS.length,
  };
}

function matches({ needle, levels }: LogFilter, row: LogRow): boolean {
  return (
    (!row.level || levels[row.level]) &&
    (!needle ||
      searchKey([row.message, row.subsystem, row.raw].filter(Boolean).join(" ")).includes(needle))
  );
}

/**
 * Tests only rows added since `previous` when the filter is the same, because searching the whole
 * buffer on every poll is slow. Keeps the array when no visible row changed.
 */
export function filterLogRows(
  source: readonly LogRow[],
  filter: LogFilter,
  previous?: FilteredLogRows,
): FilteredLogRows {
  const firstId = source[0]?.id ?? 0;
  const nextId = firstId + source.length;
  if (!filter.active) {
    return { filterKey: filter.key, rows: source, nextId };
  }
  const prior = source.length > 0 && previous?.filterKey === filter.key ? previous : undefined;
  const kept = prior?.rows ?? [];
  const firstKept = kept.findIndex((row) => row.id >= firstId);
  const retained = firstKept === 0 ? kept : firstKept < 0 ? [] : kept.slice(firstKept);
  const added = source
    .slice(Math.max(0, (prior?.nextId ?? firstId) - firstId))
    .filter((row) => matches(filter, row));
  const unchanged = added.length === 0 && retained.length === kept.length;
  return {
    filterKey: filter.key,
    rows: prior && unchanged ? kept : [...retained, ...added],
    nextId,
  };
}

/** Position of a row id in filtered or unfiltered rows, which are in id order. */
export function indexOfLogRow(rows: readonly LogRow[], id: number): number | undefined {
  let low = 0;
  let high = rows.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const found = rows[middle]!.id;
    if (found === id) {
      return middle;
    }
    if (found < id) {
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return undefined;
}
