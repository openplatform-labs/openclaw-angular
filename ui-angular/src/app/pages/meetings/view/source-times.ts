import { t } from "@ui/lib/reactive/i18n.ts";

export function dateAndTime(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleString() : t("transcripts.unknown");
}

export function timeOfDay(value: string | null | undefined): string {
  return value ? new Date(value).toLocaleTimeString() : t("transcripts.unknown");
}
