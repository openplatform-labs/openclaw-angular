import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import { createResizeObserver } from "../../../core/adapters/observers";
import { flag } from "../../../shared/carbon/carbon-element";
import { nearestPoint, type SystemsChartLine } from "../state/systems-machine-model";
import { areaPath, chartScale, linePath, scaleX, scaleY } from "./series-chart.geometry";

let instances = 0;

/** Lines over time, drawn as wide as there is room. `cursorAt` marks one time in several charts. */
@Component({
  selector: "app-systems-chart",
  template: `
    @if (width() > 0) {
      <svg [attr.width]="width()" [attr.height]="height()" aria-hidden="true">
        <defs>
          <linearGradient [attr.id]="gradientId" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stop-color="currentColor" stop-opacity="0.2" />
            <stop offset="1" stop-color="currentColor" stop-opacity="0" />
          </linearGradient>
        </defs>
        @for (y of gridLines(); track $index) {
          <line class="grid" x1="0" [attr.x2]="width()" [attr.y1]="y" [attr.y2]="y" />
        }
        @if (limitLine(); as y) {
          <line class="limit" x1="0" [attr.x2]="width()" [attr.y1]="y" [attr.y2]="y" />
        }
        @for (line of drawn(); track $index) {
          <g [attr.data-tone]="line.tone">
            @if (line.area) {
              <path [attr.d]="line.area" [attr.fill]="fill" />
            }
            <path
              class="line"
              [attr.d]="line.path"
              [attr.stroke-dasharray]="line.dashed ? '3 3' : null"
            />
            @if (line.dot; as dot) {
              <circle
                [class]="dot.cursor ? 'cursor-dot' : 'latest'"
                [attr.cx]="dot.x"
                [attr.cy]="dot.y"
                [attr.r]="dot.cursor ? 3.5 : 2.75"
              />
            }
          </g>
        }
        @if (cursorLine(); as x) {
          <line class="cursor" [attr.x1]="x" [attr.x2]="x" y1="0" [attr.y2]="height()" />
        }
      </svg>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: block;
      width: 100%;
      min-width: 0;
      touch-action: pan-y;
    }

    svg {
      display: block;
      overflow: visible;
    }

    [data-tone="load"] {
      color: var(--systems-load);
    }

    [data-tone="muted"] {
      color: var(--systems-muted);
    }

    [data-tone="memory"] {
      color: var(--systems-memory);
    }

    [data-tone="disk"] {
      color: var(--systems-disk);
    }

    [data-tone="network"] {
      color: var(--systems-network);
    }

    .grid {
      stroke: var(--border);
      stroke-width: 1;
    }

    .limit {
      stroke: var(--muted);
      stroke-dasharray: 2 4;
      stroke-opacity: 0.45;
    }

    .line {
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }

    .latest {
      fill: var(--accent);
    }

    .cursor {
      stroke: var(--muted);
      stroke-width: 1;
    }

    .cursor-dot {
      fill: var(--bg);
      stroke: currentColor;
      stroke-width: 1.5;
    }

    /* The colours of a drawing are not replaced by themselves. */
    @media (forced-colors: active) {
      g {
        color: CanvasText;
      }

      .grid,
      .limit,
      .cursor {
        stroke: GrayText;
        stroke-opacity: 1;
      }

      .latest {
        fill: Highlight;
      }

      .cursor-dot {
        fill: Canvas;
      }
    }
  `,
  host: {
    class: "systems-chart",
    role: "img",
    "[attr.aria-label]": "label()",
    "[style.height.px]": "height()",
    "(pointermove)": "moveCursor($event)",
    "(pointerleave)": "cursorMove.emit(null)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsSeriesChart {
  readonly label = input.required<string>();
  readonly lines = input.required<readonly SystemsChartLine[]>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();
  readonly height = input.required<number>();
  readonly floorMax = input<number>();
  /** A dashed reference line, such as every core busy. */
  readonly limit = input<number>();
  readonly grid = input(false, { transform: flag });
  readonly cursorAt = input<number | null>(null);
  /** The time under the pointer, or null once it left. */
  readonly cursorMove = output<number | null>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly gradientId = `systems-chart-${(instances += 1)}`;
  protected readonly fill = `url(#${this.gradientId})`;
  protected readonly width = signal(0);

  private readonly scale = computed(() =>
    chartScale({
      points: this.lines().map(({ points }) => points),
      from: this.from(),
      to: this.to(),
      width: this.width(),
      height: this.height(),
      floorMax: this.floorMax(),
      limit: this.limit(),
    }),
  );
  protected readonly gridLines = computed(() =>
    this.grid() ? [0.25, 0.5, 0.75].map((part) => (this.height() * part).toFixed(1)) : [],
  );
  protected readonly limitLine = computed(() => {
    const limit = this.limit();
    return limit ? scaleY(this.scale(), limit).toFixed(1) : null;
  });
  protected readonly cursorLine = computed(() => {
    const at = this.cursorAt();
    return at === null ? null : scaleX(this.scale(), at).toFixed(1);
  });
  protected readonly drawn = computed(() => {
    const scale = this.scale();
    const cursor = this.cursorAt();
    return this.lines().map(({ points, tone, secondary = false }) => {
      const point = secondary
        ? undefined
        : cursor === null
          ? points.findLast(({ value }) => value !== null)
          : nearestPoint(points, cursor);
      return {
        tone,
        dashed: secondary,
        path: linePath(scale, points),
        area: secondary ? "" : areaPath(scale, points),
        dot:
          point && point.value !== null
            ? {
                x: scaleX(scale, point.at),
                y: scaleY(scale, point.value),
                cursor: cursor !== null,
              }
            : null,
      };
    });
  });

  constructor() {
    const measure = () => this.width.set(this.host.clientWidth);
    afterNextRender({ read: measure });
    createResizeObserver(() => [this.host], measure);
  }

  protected moveCursor(event: PointerEvent): void {
    const { left, width } = this.host.getBoundingClientRect();
    const part = width ? Math.min(1, Math.max(0, (event.clientX - left) / width)) : 0;
    this.cursorMove.emit(this.from() + part * (this.to() - this.from()));
  }
}
