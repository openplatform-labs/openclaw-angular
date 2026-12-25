import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

export type CapacityMeterTone = "ok" | "stale" | "warn" | "danger" | "accent";

/** A share of 100, or how many of `total` places are in use (`null` when that is not known). */
export type CapacityMeterValue =
  { readonly percent: number } | { readonly total: number; readonly used: number | null };

const MAX_PIPS = 12;

/**
 * How full something is: one pip for each place, or a bar for more than twelve places and for a
 * percentage. The label says the same in words.
 *
 *     <app-capacity-meter tone="accent" [value]="{ total: 4, used: 1 }" [label]="..." />
 *
 * `--capacity-meter-width` and `--capacity-meter-height` change the size of the bar.
 */
@Component({
  selector: "app-capacity-meter",
  template: `
    @if (pips(); as pips) {
      @for (filled of pips; track $index) {
        <span class="pip" [class.filled]="filled"></span>
      }
    } @else {
      <span class="bar"><span class="fill" [style.width.%]="percent()"></span></span>
    }
  `,
  host: { role: "img", "[attr.aria-label]": "label()", "[attr.data-tone]": "tone()" },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      gap: 2px;
      align-items: center;
      width: var(--capacity-meter-width, auto);
      vertical-align: middle;

      &[data-tone="ok"] {
        color: var(--ok);
      }

      &[data-tone="stale"] {
        color: var(--muted);
      }

      &[data-tone="warn"] {
        color: var(--warn);
      }

      &[data-tone="danger"] {
        color: var(--danger);
      }

      &[data-tone="accent"] {
        color: var(--accent);
      }
    }

    .bar {
      display: block;
      width: var(--capacity-meter-width, 84px);
      height: var(--capacity-meter-height, 3px);
      overflow: hidden;
      border-radius: var(--radius-full);
      background: var(--surface-selected);
    }

    .fill {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: currentColor;
    }

    .pip {
      flex: none;
      width: 5px;
      height: 8px;
      border-radius: 2px;
      background: color-mix(in srgb, var(--muted) 25%, transparent);
    }

    .filled {
      background: currentColor;
    }

    @media (forced-colors: active) {
      .bar,
      .pip {
        border: 1px solid CanvasText;
        background: Canvas;
        forced-color-adjust: none;
      }

      .bar {
        min-height: 6px;
      }

      .fill,
      .filled {
        background: CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CapacityMeter {
  readonly value = input.required<CapacityMeterValue>();
  readonly tone = input.required<CapacityMeterTone>();
  readonly label = input.required<string>();

  protected readonly pips = computed((): readonly boolean[] | null => {
    const value = this.value();
    return "total" in value && value.total <= MAX_PIPS
      ? Array.from({ length: value.total }, (_, index) => index < (value.used ?? 0))
      : null;
  });
  protected readonly percent = computed(() => {
    const value = this.value();
    const percent = "percent" in value ? value.percent : ((value.used ?? 0) / value.total) * 100;
    return Math.min(100, Math.max(0, percent));
  });
}
