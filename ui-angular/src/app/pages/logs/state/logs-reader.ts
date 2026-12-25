import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.ts";
import { VisitMemory } from "../../../shared/history/visit-memory";
import type { LogRow } from "./log-rows";

/** Row heights measured by a virtual list, so that it can restore a position without a jump. */
export type LogsReaderGeometry = Readonly<{
  width: number;
  filter: string;
  locale: string;
  rowCount: number;
  measured: readonly Readonly<{
    item: Readonly<{
      key: string | number | bigint;
      index: number;
      start: number;
      end: number;
      size: number;
      lane: number;
    }>;
    fingerprint: number;
  }>[];
}>;

export type LogsReaderAnchor = Readonly<{
  /** The first visible row. */
  id: number;
  fingerprint: number;
  /** Pixels of that row scrolled out of view. */
  withinRow: number;
  geometry?: LogsReaderGeometry;
}>;

/** The scrolling list, as the store needs it. */
export type LogsViewport = {
  scrollToEnd(): void;
  readAnchor(): LogsReaderAnchor | null;
  restoreAnchor(id: number, withinRow: number, geometry?: LogsReaderGeometry): void;
  cancelRestore(): void;
};

export type SavedLogsReader = Readonly<{
  scopeKey: number;
  file: string;
  bootId: string | undefined;
  cursor: number;
  fingerprint: number;
  /** Rows below the anchor, which locate it when the same tail is read again. */
  rowsAfter: number;
  withinRow: number;
  geometry?: LogsReaderGeometry;
}>;

export type LogsTailPosition = Readonly<{
  scopeKey: number;
  file: string;
  bootId: string | undefined;
  cursor: number;
}>;

export const logRowFingerprint = (row: LogRow) => fnv1aUtf16(row.raw);

const savedReaders = new VisitMemory<SavedLogsReader>();

export function readSavedLogsReader(
  entry: NavigationHistoryEntry | null | undefined,
): SavedLogsReader | undefined {
  return savedReaders.get(entry);
}

/** Remembers a position for as long as the history entry can be returned to. */
export function saveLogsReader(entry: NavigationHistoryEntry, reader?: SavedLogsReader): void {
  if (reader) {
    savedReaders.set(entry, reader);
  } else {
    savedReaders.delete(entry);
  }
}

export function describeLogsReader(
  anchor: LogsReaderAnchor,
  rows: readonly LogRow[],
  position: LogsTailPosition,
): SavedLogsReader | undefined {
  const last = rows.at(-1);
  return (
    last && {
      ...position,
      fingerprint: anchor.fingerprint,
      rowsAfter: last.id - anchor.id,
      withinRow: anchor.withinRow,
      geometry: anchor.geometry,
    }
  );
}

/**
 * Finds the saved row in a replayed tail. "wait" means the replay has not reached the saved
 * position yet; undefined means the position is gone and the reader should follow the end.
 */
export function locateSavedLogsRow(
  saved: SavedLogsReader,
  rows: readonly LogRow[],
  tail: LogsTailPosition & { reset: boolean; received: number },
): LogRow | "wait" | undefined {
  const sameSource =
    saved.scopeKey === tail.scopeKey &&
    saved.file === tail.file &&
    saved.bootId === tail.bootId &&
    !tail.reset;
  if (sameSource && tail.cursor < saved.cursor && tail.received > 0) {
    return "wait";
  }
  const index = rows.length - 1 - saved.rowsAfter;
  const row = sameSource && tail.cursor === saved.cursor && index >= 0 ? rows[index] : undefined;
  return row && logRowFingerprint(row) === saved.fingerprint ? row : undefined;
}
