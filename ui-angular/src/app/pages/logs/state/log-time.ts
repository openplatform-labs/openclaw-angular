export function createLogTimeFormat(locale: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function sameLogTimeFormat(left: Intl.DateTimeFormat, right: Intl.DateTimeFormat): boolean {
  const before = left.resolvedOptions();
  const after = right.resolvedOptions();
  return before.locale === after.locale && before.timeZone === after.timeZone;
}

/** Text that is not a date is shown as it was logged. */
export function formatLogTime(
  value: string | null | undefined,
  format: Intl.DateTimeFormat,
): string {
  if (!value) {
    return "";
  }
  const at = new Date(value).getTime();
  return Number.isNaN(at) ? value : format.format(at);
}

/** Width of the time column in monospace cells; CJK characters take two. */
export function logTimeCells(format: Intl.DateTimeFormat): number {
  const sample = format.format(new Date(2026, 11, 31, 22, 22, 22));
  return [...sample].reduce((cells, char) => cells + (char.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);
}
