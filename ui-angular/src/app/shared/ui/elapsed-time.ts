import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatDurationCompact, formatDurationHuman } from "@ui/lib/format-duration.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { createVisibleTime } from "../../core/adapters/visible-clock";
import { flag } from "../carbon/carbon-element";

/** The time since `startMs`, counting each second, or up to `endMs`. */
@Component({
  selector: "app-elapsed-time",
  template: "{{ label() }}",
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ElapsedTime {
  readonly startMs = input.required<number | null | undefined>();
  readonly endMs = input<number | null>();
  readonly minimumUnit = input<"second" | "minute">("second");
  readonly singleUnit = input(false, { transform: flag });
  readonly includeSeconds = input<boolean>();
  readonly paused = input(false, { transform: flag });

  // The timer runs only while the text can change.
  private readonly now = createVisibleTime(1_000, {
    active: () => this.startMs() != null && this.endMs() == null && !this.paused(),
  });
  protected readonly label = computed(() => {
    i18nRevision();
    const start = this.startMs();
    if (start == null) return "";
    const minutes = this.minimumUnit() === "minute";
    const end = this.endMs() ?? (this.paused() ? Date.now() : this.now());
    const elapsed = Math.max(minutes ? 60_000 : 1_000, end - start);
    return this.singleUnit()
      ? formatDurationHuman(elapsed)
      : formatDurationCompact(minutes ? Math.floor(elapsed / 60_000) * 60_000 : elapsed, {
          includeSeconds: this.includeSeconds(),
        });
  });
}
