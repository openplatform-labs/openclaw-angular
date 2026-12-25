import { formatIsoDate } from "@ui/pages/usage/helpers.ts";
import type { UsageFilterState } from "@ui/pages/usage/usage-state-types.ts";

type TimeZone = UsageFilterState["timeZone"];
type DateRange = Pick<UsageFilterState, "startDate" | "endDate">;

/** Before the first session of any installation. */
const FIRST_DATE = "1970-01-01";

export const DATE_PRESETS = [
  { value: "1", labelKey: "usage.presets.today" },
  { value: "7", labelKey: "usage.presets.last7d" },
  { value: "30", labelKey: "usage.presets.last30d" },
  { value: "90", labelKey: "usage.presets.last90d" },
  { value: "365", labelKey: "usage.presets.last1y" },
  { value: "all", labelKey: "usage.presets.all" },
] as const;

export function presetRange(preset: string, timeZone: TimeZone): DateRange {
  const end = new Date();
  const endDate = formatIsoDate(end, timeZone);
  if (preset === "all") {
    return { startDate: FIRST_DATE, endDate };
  }
  const start = new Date(end);
  const earlier = Number(preset) - 1;
  if (timeZone === "utc") {
    start.setUTCDate(start.getUTCDate() - earlier);
  } else {
    start.setDate(start.getDate() - earlier);
  }
  return { startDate: formatIsoDate(start, timeZone), endDate };
}

/** The preset that means this range today, or an empty text. */
export function selectedPreset({
  startDate,
  endDate,
  timeZone,
}: DateRange & { readonly timeZone: TimeZone }): string {
  if (startDate === FIRST_DATE) {
    return "all";
  }
  const match = DATE_PRESETS.find(({ value }) => {
    const range = presetRange(value, timeZone);
    return range.startDate === startDate && range.endDate === endDate;
  });
  return match?.value ?? "";
}
