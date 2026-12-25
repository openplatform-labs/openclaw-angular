import { inject } from "@angular/core";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { formatTimeMs } from "@ui/lib/format.ts";
import { I18nService } from "../../../../core/i18n/i18n.service";

/** A steady colour for each category, because the plugin invents their names. */
export function categoryHue(category: string): number {
  let hash = 0;
  for (let index = 0; index < category.length; index += 1) {
    hash = (hash * 31 + category.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

/** Times and durations in the language of the reader, tracked where they are read. */
export function injectLogbookFormat() {
  const i18n = inject(I18nService);
  return {
    clock(ms: number, timeZone: string): string {
      i18n.locale();
      return formatTimeMs(ms, { hour: "2-digit", minute: "2-digit", timeZone }, "");
    },
    duration(ms: number): string {
      i18n.locale();
      return formatDurationCompact(ms) ?? "0s";
    },
  };
}
