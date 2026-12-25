import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import close from "@carbon/icons/es/close/16.js";
import download from "@carbon/icons/es/download/16.js";
import pause from "@carbon/icons/es/pause/16.js";
import time from "@carbon/icons/es/time/16.js";
import undo from "@carbon/icons/es/undo/16.js";
import warning from "@carbon/icons/es/warning--alt/16.js";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { flag } from "../../../shared/carbon/carbon-element";
import { Spinner } from "../../../shared/ui/spinner";

const ICONS = {
  alertTriangle: warning,
  check: checkmark,
  clock: time,
  download,
  pause,
  rotateCcw: undo,
  x: close,
} as const;

/** One entry of the timeline: `<li appUpdateEvent tone="ok" icon="check" [heading]="…">…</li>`. */
@Component({
  selector: "li[appUpdateEvent]",
  imports: [IconDirective, Spinner],
  template: `
    <span class="updates-event__mark" aria-hidden="true">
      @if (busy()) {
        <app-spinner [size]="14" />
      } @else if (glyph(); as glyph) {
        <svg [appIcon]="glyph"></svg>
      }
    </span>
    <div class="updates-event__main">
      <div class="updates-event__head">
        <h3 class="updates-event__title">{{ heading() }}</h3>
        @if (when(); as when) {
          <span class="updates-event__when">{{ when }}</span>
        }
      </div>
      <ng-content />
    </div>
  `,
  host: { class: "updates-event", "[attr.data-tone]": "tone()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateEvent {
  readonly tone = input.required<"ok" | "accent" | "warn" | "danger" | "quiet">();
  readonly icon = input<keyof typeof ICONS | null>(null);
  readonly busy = input(false, { transform: flag });
  readonly heading = input.required<string>();
  readonly when = input<string | null>(null);

  protected readonly glyph = computed(() => {
    const icon = this.icon();
    // The mark of a quiet entry is a small dot without room for one.
    return icon && this.tone() !== "quiet" ? ICONS[icon] : null;
  });
}
