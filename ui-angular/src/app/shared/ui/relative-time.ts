import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { asDateTimestampMs } from "@openclaw/normalization-core/number-coercion";
import { formatDateTimeMs, formatRelativeTimestamp } from "@ui/lib/format.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";

/** "5m ago", kept up to date while the page is visible. The full date is the tooltip. */
@Component({
  selector: "app-relative-time",
  template: `
    @if (time(); as time) {
      <time [attr.datetime]="time.iso" [attr.title]="time.date">{{ time.label }}</time>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RelativeTime {
  readonly timestampMs = input.required<number | null | undefined>();

  private readonly timestamp = computed(() => asDateTimestampMs(this.timestampMs()));
  private readonly now = createVisibleTime(60_000, {
    active: () => this.timestamp() !== undefined,
  });
  protected readonly time = computed(() => {
    const timestamp = this.timestamp();
    if (timestamp === undefined) return undefined;
    i18nRevision();
    this.now();
    return {
      iso: new Date(timestamp).toISOString(),
      date: formatDateTimeMs(timestamp),
      label: formatRelativeTimestamp(timestamp),
    };
  });
}
