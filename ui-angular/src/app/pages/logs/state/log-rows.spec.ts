import { expect, it } from "vitest";
import { DEFAULT_LOG_LEVEL_FILTERS, type LogLevel } from "@ui/pages/logs/log-lines.ts";
import {
  createLogFilter,
  filterLogRows,
  indexOfLogRow,
  LOG_BUFFER_LIMIT,
  retainLogRows,
  type LogRow,
} from "./log-rows";
import { createLogTimeFormat, formatLogTime, logTimeCells, sameLogTimeFormat } from "./log-time";

const row = (id: number, message: string, level: LogLevel | null = null): LogRow => ({
  id,
  raw: message,
  message,
  level,
});
const rowsFrom = (first: number, count: number) =>
  Array.from({ length: count }, (_, i) => row(first + i, `line ${first + i}`));
const ids = (rows: readonly LogRow[]) => rows.map(({ id }) => id);

it("evicts the oldest rows only above the limit", () => {
  const full = retainLogRows([], rowsFrom(0, LOG_BUFFER_LIMIT));
  expect(full.evicted).toBe(false);
  expect(retainLogRows(full.rows, [])).toEqual({ rows: full.rows, evicted: false });
  const over = retainLogRows(full.rows, rowsFrom(LOG_BUFFER_LIMIT, 3));
  expect(over.evicted).toBe(true);
  expect(over.rows).toHaveLength(LOG_BUFFER_LIMIT);
  expect(over.rows[0]?.id).toBe(3);
});

it("matches text without regard to case, accents form and final sigma", () => {
  const filter = createLogFilter("  CAFE\u0301 οσ  ", DEFAULT_LOG_LEVEL_FILTERS);
  const rows = [row(0, "Café ΟΣ info"), row(1, "Café ος error"), row(2, "beta")];
  expect(ids(filterLogRows(rows, filter).rows)).toEqual([0, 1]);
});

it("keeps rows without a level when levels are filtered", () => {
  const filter = createLogFilter("", { ...DEFAULT_LOG_LEVEL_FILTERS, info: false });
  const rows = [row(0, "a", "info"), row(1, "b"), row(2, "c", "error")];
  expect(ids(filterLogRows(rows, filter).rows)).toEqual([1, 2]);
});

it("extends a filtered list, drops evicted rows and keeps its identity otherwise", () => {
  const filter = createLogFilter("x", DEFAULT_LOG_LEVEL_FILTERS);
  const source = [row(0, "x0"), row(1, "y"), row(2, "x2")];
  const first = filterLogRows(source, filter);
  expect(ids(first.rows)).toEqual([0, 2]);

  const quiet = filterLogRows([...source, row(3, "y3")], filter, first);
  expect(quiet.rows).toBe(first.rows);
  const grown = filterLogRows([source[2]!, row(3, "y3"), row(4, "x4")], filter, quiet);
  expect(ids(grown.rows)).toEqual([2, 4]);
  // Replaced contents have only new ids.
  expect(ids(filterLogRows([row(9, "x9"), row(10, "y")], filter, grown).rows)).toEqual([9]);
  expect(filterLogRows([], filter, grown).rows).toEqual([]);
  const other = createLogFilter("y", DEFAULT_LOG_LEVEL_FILTERS);
  expect(ids(filterLogRows(source, other, first).rows)).toEqual([1]);
});

it("finds rows by id", () => {
  const rows = [row(3, "a"), row(5, "b"), row(9, "c")];
  expect([3, 5, 9, 4, 10].map((id) => indexOfLogRow(rows, id))).toEqual([
    0,
    1,
    2,
    undefined,
    undefined,
  ]);
});

it("formats times and leaves unknown text alone", () => {
  const format = createLogTimeFormat("en-GB");
  expect(formatLogTime("2026-08-01T15:00:00", format)).toBe("15:00:00");
  expect(formatLogTime("yesterday", format)).toBe("yesterday");
  expect(formatLogTime(null, format)).toBe("");
  expect(logTimeCells(format)).toBe(8);
  expect(sameLogTimeFormat(format, createLogTimeFormat("en-GB"))).toBe(true);
  expect(sameLogTimeFormat(format, createLogTimeFormat("ko"))).toBe(false);
});
