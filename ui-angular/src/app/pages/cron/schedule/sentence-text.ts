import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import { ALL_DAYS, WEEKDAYS, WEEKEND } from "@ui/pages/cron/schedule-sentence.ts";

export function weekdayName(day: number, style: "short" | "long" | "narrow"): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: style }).format(
    new Date(2023, 0, 1 + day),
  );
}

export function timeLabel(hour: number, minute = 0): string {
  return new Intl.DateTimeFormat(getLocale(), { hour: "numeric", minute: "2-digit" }).format(
    new Date(2023, 0, 1, hour, minute),
  );
}

export function daysLabel(days: readonly number[]): string {
  const are = (expected: readonly number[]) =>
    days.length === expected.length && expected.every((day) => days.includes(day));
  if (are(ALL_DAYS)) return t("cron.schedule.everyDay");
  if (are(WEEKDAYS)) return t("cron.schedule.weekdays");
  if (are(WEEKEND)) return t("cron.schedule.weekend");
  return new Intl.ListFormat(getLocale(), { style: "narrow", type: "conjunction" }).format(
    days.map((day) => weekdayName(day, "short")),
  );
}
