import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatDateTimeMs, formatRelativeTimestamp } from "@ui/lib/reactive/format.ts";

const RELATIVE_DATE_MS = 7 * 24 * 60 * 60 * 1000;

/** How long ago something was, or its day when that is more than a week. */
@Component({
  selector: "app-reader-date",
  template: `
    @if (value(); as date) {
      <time [attr.datetime]="date" [title]="title()">{{ label() }}</time>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderDate {
  readonly value = input<string>();

  private readonly time = computed(() => {
    const time = new Date(this.value() ?? "").getTime();
    return Number.isNaN(time) ? undefined : time;
  });
  /** A date that is none is shown as it came. */
  protected readonly title = computed(() => {
    const time = this.time();
    return time === undefined ? (this.value() ?? "") : formatDateTimeMs(time);
  });
  protected readonly label = computed(() => {
    const time = this.time();
    if (time === undefined) {
      return this.value();
    }
    return Date.now() - time < RELATIVE_DATE_MS
      ? formatRelativeTimestamp(time)
      : formatDateTimeMs(time, { dateStyle: "medium" });
  });
}
