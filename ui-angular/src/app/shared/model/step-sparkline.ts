import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

const WIDTH = 120;
const HEIGHT = 28;

/** One flat step for each value, scaled to the highest one. */
export function steppedPath(values: readonly number[], width = WIDTH, height = HEIGHT): string {
  const amounts = values.map((value) => (Number.isFinite(value) && value > 0 ? value : 0));
  const highest = Math.max(...amounts, 0);
  if (highest === 0) {
    return `M0 ${height - 1} H${width}`;
  }
  const step = width / amounts.length;
  return amounts
    .map((amount, index) => {
      const y = (height - 1 - (amount / highest) * (height - 4)).toFixed(1);
      return `${index === 0 ? `M0 ${y}` : `V${y}`} H${((index + 1) * step).toFixed(1)}`;
    })
    .join(" ");
}

/** The course of a cost or a count over some days, without axes. */
@Component({
  selector: "app-step-sparkline",
  template: `
    <svg [attr.viewBox]="viewBox" preserveAspectRatio="none" aria-hidden="true">
      <path [attr.d]="path()" />
    </svg>
  `,
  host: { role: "img", "[attr.aria-label]": "label()" },
  styles: `
    :host {
      display: block;
      width: 120px;
      height: 24px;
    }

    svg {
      display: block;
      width: 100%;
      height: 100%;
    }

    path {
      fill: none;
      stroke: var(--accent-2);
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }

    @media (forced-colors: active) {
      path {
        stroke: CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepSparkline {
  readonly values = input.required<readonly number[]>();
  readonly label = input.required<string>();

  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly path = computed(() => steppedPath(this.values()));
}
