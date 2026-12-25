import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { formatDurationCompact } from "@ui/lib/format-duration.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import type { SparklineSample } from "@ui/lib/sparkline-types.ts";

export type { SparklineSample } from "@ui/lib/sparkline-types.ts";
import { flag } from "../carbon/carbon-element";

const WIDTH = 100;
const HEIGHT = 40;
const TOP_PADDING = 4;
let instances = 0;

/**
 * A number that changes over time, with its line. Pointing at the line reads an earlier sample.
 * The line has the colour of the element's text.
 */
@Component({
  selector: "app-sparkline",
  template: `
    <div class="head">
      <span class="label">{{ label() }}</span>
      @if (sub()) {
        <span class="sub">{{ sub() }}</span>
      }
    </div>
    <div class="value">
      {{ value() }}
      @if (age()) {
        <span class="age">−{{ age() }}</span>
      }
    </div>
    @if (shown()?.secondary; as secondary) {
      <div class="secondary">{{ secondary }}</div>
    }
    @if (samples().length > 1) {
      <div class="chart" (pointermove)="point($event)" (pointerleave)="pointed.set(null)">
        <svg
          [attr.viewBox]="viewBox"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient [id]="gradientId" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="currentColor" stop-opacity="0.28" />
              <stop offset="1" stop-color="currentColor" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          <polygon [attr.points]="area()" [attr.fill]="'url(#' + gradientId + ')'" />
          @for (layer of layers(); track $index) {
            <polygon class="layer" [attr.points]="layer.points" [style.fill]="layer.color" />
          }
          <polyline [attr.points]="line()" />
        </svg>
        @if (pointed() !== null) {
          <div class="hairline" [style.left.%]="left()"></div>
        }
        <div
          class="dot"
          [class.now]="pointed() === null"
          [style.left]="pointed() === null ? 'calc(100% - 3px)' : left() + '%'"
          [style.top.%]="top()"
        ></div>
      </div>
    }
  `,
  host: {
    "[attr.data-layout]": "layout()",
    "[class.degraded]": "degraded()",
    "[class.plain-label]": "plainLabel()",
  },
  styles: `
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      min-width: 0;
      padding: 8px 10px 0;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg-hover);
      color: var(--accent-2);
    }

    :host(.degraded) {
      border-color: color-mix(in srgb, var(--danger) 35%, var(--border));
      color: var(--danger);
    }

    .head {
      overflow: hidden;
      color: var(--muted);
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .label {
      font-size: 9.5px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }

    .sub {
      margin-inline-start: 4px;
      font-family: var(--mono);
      font-size: 10px;
    }

    .value {
      margin: 3px 0 2px;
      color: var(--text);
      font-family: var(--mono);
      font-size: 16px;
      line-height: 1.2;
    }

    .age {
      margin-inline-start: 4px;
      color: var(--muted);
      font-size: 10px;
    }

    .secondary {
      color: var(--muted);
      font-size: 10px;
      line-height: 12px;
      white-space: nowrap;
    }

    /* Time runs from left to right in every language, like the numbers on it. */
    .chart {
      position: relative;
      direction: ltr;
      margin: auto -10px 0;
    }

    svg {
      display: block;
      width: 100%;
      height: var(--sparkline-height, 40px);
    }

    polyline {
      fill: none;
      stroke: currentColor;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-width: 1.5;
      vector-effect: non-scaling-stroke;
    }

    .layer {
      opacity: 0.8;
    }

    .hairline {
      position: absolute;
      inset-block: 0;
      width: 1px;
      background: color-mix(in srgb, currentColor 40%, transparent);
      pointer-events: none;
    }

    .dot {
      position: absolute;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: currentColor;
      translate: -50% -50%;
      pointer-events: none;
    }

    :host(:not([data-layout="row"])) {
      polyline {
        filter: drop-shadow(0 0 4px color-mix(in srgb, currentColor 45%, transparent));
      }

      .now {
        box-shadow: 0 0 6px 1px color-mix(in srgb, currentColor 60%, transparent);
        animation: app-sparkline-pulse 2s ease-in-out infinite;
      }
    }

    @keyframes app-sparkline-pulse {
      50% {
        box-shadow: 0 0 2px 0 color-mix(in srgb, currentColor 30%, transparent);
      }
    }

    :host(.plain-label:not([data-layout="row"])) {
      .head {
        display: grid;
        gap: 2px;
      }

      .label {
        letter-spacing: normal;
        overflow-wrap: anywhere;
        text-transform: none;
        white-space: normal;
      }

      .sub {
        margin: 0;
      }
    }

    :host([data-layout="mini"]) {
      min-height: 50px;
      padding: 4px 5px 0;

      .head {
        display: flex;
        line-height: 1;
      }

      .label {
        overflow: hidden;
        font-size: 8.5px;
        letter-spacing: 0.03em;
        text-overflow: ellipsis;
      }

      .sub {
        display: none;
      }

      .value {
        margin: 2px 0 1px;
        overflow: hidden;
        font-size: 11px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .secondary {
        font-size: 8px;
        line-height: 9px;
      }

      .chart {
        margin-inline: -5px;
      }

      svg {
        height: var(--sparkline-height, 20px);
      }
    }

    :host([data-layout="row"]) {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto var(--sparkline-width, 140px);
      grid-template-rows: auto minmax(calc(var(--control-ui-text-sm) * 1.45), auto);
      grid-template-areas: "label value trend" "detail aside trend";
      column-gap: var(--space-4);
      align-items: start;
      min-height: var(--list-row-min-height);
      padding: var(--list-row-padding);
      overflow: visible;
      border: 0;
      border-radius: 0;
      background: transparent;

      .head {
        display: contents;
      }

      .label {
        grid-area: label;
        overflow: visible;
        color: var(--text-strong);
        font-size: var(--control-ui-text-md);
        font-weight: var(--list-row-title-weight);
        line-height: 1.35;
        letter-spacing: normal;
        text-transform: none;
        overflow-wrap: anywhere;
        white-space: normal;
      }

      .sub {
        grid-area: detail;
        margin: 0;
        overflow: visible;
        font-family: inherit;
        font-size: var(--control-ui-text-sm);
        line-height: 1.45;
        overflow-wrap: anywhere;
        white-space: normal;
      }

      .value {
        grid-area: value;
        margin: 0;
        color: var(--text-strong);
        font-family: inherit;
        font-size: var(--control-ui-text-md);
        font-weight: var(--list-row-title-weight);
        font-variant-numeric: tabular-nums;
        line-height: 1.35;
        text-align: end;
        white-space: nowrap;
      }

      .age {
        margin: 0;
        font-size: var(--control-ui-text-sm);
        font-weight: 400;
      }

      .secondary {
        grid-area: aside;
        font-size: var(--control-ui-text-sm);
        font-variant-numeric: tabular-nums;
        line-height: 1.45;
        text-align: end;
      }

      .chart {
        grid-area: trend;
        align-self: center;
        margin: 0;
      }

      svg {
        height: var(--sparkline-height, 32px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      :host .now {
        animation: none;
      }
    }

    @media (forced-colors: active) {
      .dot,
      .hairline {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sparkline {
  readonly label = input.required<string>();
  readonly sub = input("");
  /** Oldest first. The line appears from the second one on. */
  readonly samples = input.required<readonly SparklineSample[]>();
  readonly format = input<(value: number) => string>(String);
  /** The scale reaches at least this far, so that small changes of a small value stay small. */
  readonly floorMax = input(0);
  /** Starts the scale near the lowest sample instead of at 0. */
  readonly autorange = input(false, { transform: flag });
  /** CSS colours for the parts in `stack` of the samples, from the bottom up. */
  readonly stackColors = input<readonly string[]>([]);
  readonly degraded = input(false, { transform: flag });
  /** The label is a name with its own capitals, like a path: it keeps them, and wraps. */
  readonly plainLabel = input(false, { transform: flag });
  /** A box of its own, a small one for a widget that floats, or a line of a settings list. */
  readonly layout = input<"tile" | "mini" | "row">("tile");

  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly gradientId = `app-sparkline-${(instances += 1)}`;

  /** The place of the sample under the pointer. Another number of samples can take it away. */
  protected readonly pointed = linkedSignal<number, number | null>({
    source: () => this.samples().length,
    computation: (count, previous) => {
      const index = previous?.value ?? null;
      return index !== null && index < count && count > 1 ? index : null;
    },
  });
  protected readonly shown = computed(() => this.samples().at(this.pointed() ?? -1));
  protected readonly value = computed(() => {
    i18nRevision();
    const shown = this.shown();
    return shown ? this.format()(shown.value) : "–";
  });
  protected readonly age = computed(() => {
    i18nRevision();
    const latest = this.samples().at(-1);
    const shown = this.shown();
    return latest && shown && latest.at > shown.at
      ? formatDurationCompact(latest.at - shown.at)
      : undefined;
  });

  private readonly scale = computed(() => {
    const values = this.samples().map((sample) => sample.value);
    const max = Math.max(this.floorMax(), ...values);
    if (!this.autorange()) return { base: 0, span: max > 0 ? max : 1 };
    const min = values.length > 0 ? Math.min(...values) : 0;
    const spread = Math.max(max - min, max * 0.02, 1e-9);
    const base = Math.max(min - spread * 0.5, 0);
    return { base, span: Math.max(max - base, 1e-9) };
  });
  protected readonly line = computed(() =>
    this.samples()
      .map((sample, index) => this.place(index, sample.value))
      .join(" "),
  );
  protected readonly area = computed(() => `0,${HEIGHT} ${this.line()} ${WIDTH},${HEIGHT}`);

  /** One shape for each colour, or several where some samples do not say their parts. */
  protected readonly layers = computed(() => {
    const colors = this.stackColors();
    return colors.flatMap((color, layer) => {
      const shapes: { points: string; color: string }[] = [];
      let upper: string[] = [];
      let lower: string[] = [];
      const finish = () => {
        if (upper.length > 1) {
          shapes.push({ points: [...upper, ...lower.toReversed()].join(" "), color });
        }
        upper = [];
        lower = [];
      };
      for (const [index, { stack }] of this.samples().entries()) {
        if (stack?.length !== colors.length) {
          finish();
          continue;
        }
        const base = stack.slice(0, layer).reduce((sum, part) => sum + part, 0);
        lower.push(this.place(index, base));
        upper.push(this.place(index, base + (stack[layer] ?? 0)));
      }
      finish();
      return shapes;
    });
  });

  protected readonly left = computed(
    () => ((this.pointed() ?? 0) / Math.max(this.samples().length - 1, 1)) * 100,
  );
  protected readonly top = computed(() => (this.y(this.shown()?.value ?? 0) / HEIGHT) * 100);

  protected point(event: PointerEvent): void {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const last = this.samples().length - 1;
    const index = Math.round(((event.clientX - left) / Math.max(width, 1)) * last);
    this.pointed.set(Math.min(Math.max(index, 0), last));
  }

  private place(index: number, value: number): string {
    return `${(index * WIDTH) / (this.samples().length - 1)},${this.y(value)}`;
  }

  private y(value: number): number {
    const { base, span } = this.scale();
    const ratio = Math.min(Math.max((value - base) / span, 0), 1);
    return HEIGHT - ratio * (HEIGHT - TOP_PADDING);
  }
}
