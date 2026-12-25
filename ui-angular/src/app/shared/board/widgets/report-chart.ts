import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { BoardReport } from "@openclaw-src/boards/board-report.ts";

export type ReportChartBlock = Extract<BoardReport["blocks"][number], { type: "chart" }>;

/** The drawing area, in the units of its viewBox. */
const LEFT = 16;
const WIDTH = 608;
const BOTTOM = 164;
const HEIGHT = 148;

/**
 * A small chart of a report. The drawing is for the eye only: the list below it has every value.
 * Source: ReportChart in ui/src/lib/board/widgets/report.tsx.
 */
@Component({
  selector: "app-report-chart",
  template: `
    @let shape = geometry();
    <figure class="board-report__chart">
      @if (block().title) {
        <figcaption>{{ block().title }}</figcaption>
      }
      <svg viewBox="0 0 640 180" aria-hidden="true">
        <line
          class="board-report__axis"
          x1="16"
          x2="624"
          [attr.y1]="shape.baseline"
          [attr.y2]="shape.baseline"
        />
        @if (shape.line) {
          <polyline class="board-report__line" [attr.points]="shape.line" />
          @for (point of shape.points; track $index) {
            <circle class="board-report__point" r="3" [attr.cx]="point.x" [attr.cy]="point.y" />
          }
        } @else {
          @for (bar of shape.bars; track $index) {
            <rect
              class="board-report__bar"
              rx="2"
              [attr.x]="bar.x"
              [attr.y]="bar.y"
              [attr.width]="bar.width"
              [attr.height]="bar.height"
            />
          }
        }
      </svg>
      <dl class="board-report__values">
        @for (point of block().points; track $index) {
          <div>
            <dt>{{ point.label }}</dt>
            <dd>{{ point.value }}</dd>
          </div>
        }
      </dl>
    </figure>
  `,
  styles: `
    svg {
      display: block;
      width: 100%;
      height: auto;
      margin-bottom: 10px;
    }

    .board-report__axis {
      stroke: var(--border);
      stroke-width: 1;
    }

    .board-report__line {
      fill: none;
      stroke: var(--accent);
      stroke-width: 2.5;
      stroke-linejoin: round;
    }

    .board-report__bar,
    .board-report__point {
      fill: var(--accent);
    }

    dd {
      color: var(--text-strong);
      font-variant-numeric: tabular-nums;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportChart {
  readonly block = input.required<ReportChartBlock>();

  protected readonly geometry = computed(() => {
    const { points, style } = this.block();
    const values = points.map((point) => point.value);
    const minimum = Math.min(0, ...values);
    const span = Math.max(0, ...values) - minimum || 1;
    const y = (value: number) => BOTTOM - ((value - minimum) / span) * HEIGHT;
    const baseline = y(0);
    if (style === "line") {
      const step = WIDTH / Math.max(1, values.length - 1);
      const marks = values.map((value, index) => ({
        x: values.length === 1 ? LEFT + WIDTH / 2 : LEFT + index * step,
        y: y(value),
      }));
      return {
        baseline,
        line: marks.map((mark) => `${mark.x},${mark.y}`).join(" "),
        points: marks,
        bars: [],
      };
    }
    const width = WIDTH / values.length;
    return {
      baseline,
      line: "",
      points: [],
      bars: values.map((value, index) => ({
        x: LEFT + (index + 0.5) * width - width * 0.35,
        y: Math.min(y(value), baseline),
        width: width * 0.7,
        height: Math.max(1, Math.abs(y(value) - baseline)),
      })),
    };
  });
}
