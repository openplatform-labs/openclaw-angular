import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
  viewChildren,
} from "@angular/core";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type { SessionUsageTimeSeries } from "@openclaw-src/shared/session-usage-timeseries-types.ts";
import type { PanelRefreshStatus as RefreshStatus } from "@ui/components/panel-refresh-status-state.ts";
import { formatPartialCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageDetailPresentation } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { PanelRefreshStatus } from "../../../shared/panel/refresh-status";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { TIME_SERIES_FRAME, type TimeSeriesView } from "./time-series.model";
import { TOKEN_CATEGORIES } from "./token-categories";

export type TimeSeriesRange = {
  /** The points that the range was chosen from. By now there may be others. */
  readonly series: SessionUsageTimeSeries;
  readonly start: number | null;
  readonly end: number | null;
};

type Side = "left" | "right";
type Mode = UsageDetailPresentation["timeSeriesMode"];
type Breakdown = UsageDetailPresentation["timeSeriesBreakdownMode"];

const SIDES: readonly Side[] = ["left", "right"];

/** The usage of one session over time. Two handles limit the session details to a part of it. */
@Component({
  selector: "app-usage-time-series",
  imports: [CdsButton, PanelRefreshStatus, SettingsSegmentedButtons, TranslatePipe],
  templateUrl: "./time-series.html",
  styleUrls: ["./token-colors.css", "./time-series.css"],
  host: { class: "session-timeseries-compact" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimeSeries {
  readonly view = input.required<TimeSeriesView>();
  readonly status = input.required<RefreshStatus>();
  /** The first answer is on its way. */
  readonly loading = input(false);
  readonly mode = input.required<Mode>();
  readonly breakdown = input.required<Breakdown>();
  readonly modeChange = output<Mode>();
  readonly breakdownChange = output<Breakdown>();
  readonly rangeChange = output<TimeSeriesRange>();

  private readonly i18n = inject(I18nService);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>("svg");
  private readonly handleZones = viewChildren<ElementRef<HTMLElement>>("zone");
  private drag: { readonly pointerId: number; readonly move: (clientX: number) => void } | null =
    null;

  protected readonly frame = TIME_SERIES_FRAME;

  protected readonly chart = computed(() => (this.loading() ? null : this.view().chart));
  protected readonly modes = computed(() => [
    { value: "per-turn" as const, label: this.i18n.t("usage.details.perTurn") },
    { value: "cumulative" as const, label: this.i18n.t("usage.details.cumulative") },
  ]);
  protected readonly breakdowns = computed(() => [
    { value: "total" as const, label: this.i18n.t("usage.daily.total") },
    { value: "by-type" as const, label: this.i18n.t("usage.daily.byType") },
  ]);
  protected readonly errorMessage = computed(() => {
    const { error } = this.status();
    return error
      ? this.i18n.t("usage.details.loadFailed", {
          detail: normalizeLowercaseStringOrEmpty(this.i18n.t("usage.details.usageOverTime")),
          error,
        })
      : undefined;
  });

  protected readonly handles = computed(() => {
    const chart = this.chart();
    if (!chart) {
      return [];
    }
    return SIDES.map((side) => {
      const left = side === "left";
      const [value, x] = left ? [chart.from, chart.fromX] : [chart.to, chart.toX];
      return {
        side,
        x,
        labelKey: left ? "usage.details.rangeStart" : "usage.details.rangeEnd",
        value,
        min: left ? chart.first : chart.from,
        max: left ? chart.to : chart.last,
        text: chart.formatFull(value),
        position: `${((x / TIME_SERIES_FRAME.width) * 100).toFixed(1)}%`,
      };
    });
  });

  protected readonly summary = computed(() => {
    const chart = this.chart();
    if (!chart) {
      return null;
    }
    this.i18n.locale();
    const { selection, totals } = chart;
    const count = chart.points.length;
    return {
      range: selection
        ? this.i18n.t("usage.details.turnRange", {
            start: String(selection.start),
            end: String(selection.end),
            total: String(count),
          })
        : "",
      facts: [
        selection
          ? `${chart.formatAxis(chart.from)}–${chart.formatAxis(chart.to)}`
          : `${count} ${this.i18n.t("usage.overview.messagesAbbrev")}`,
        formatUsageTokens(totals.totalTokens),
        formatPartialCost(totals.cost, totals.costPartial),
      ].join(" · "),
    };
  });

  protected readonly types = computed(() => {
    const chart = this.chart();
    if (!chart || this.mode() !== "per-turn" || this.breakdown() !== "by-type") {
      return null;
    }
    this.i18n.locale();
    const total = TOKEN_CATEGORIES.reduce((sum, { key }) => sum + chart.totals[key], 0);
    return {
      total: formatUsageTokens(total),
      parts: TOKEN_CATEGORIES.map(({ key, className, labelKey, hintKey }) => ({
        className,
        label: this.i18n.t(labelKey),
        hint: this.i18n.t(hintKey),
        value: formatUsageTokens(chart.totals[key]),
        width: `${(total > 0 ? (chart.totals[key] / total) * 100 : 0).toFixed(1)}%`,
      })),
    };
  });

  protected reset(): void {
    const series = this.chart()?.series;
    if (series) {
      // The button goes away.
      this.handleZones()[0]?.nativeElement.focus({ preventScroll: true });
      this.rangeChange.emit({ series, start: null, end: null });
    }
  }

  protected keydown(event: KeyboardEvent, side: Side): void {
    const chart = this.chart();
    const handle = this.handles().find((entry) => entry.side === side);
    if (!chart || !handle) {
      return;
    }
    const times = chart.points.map((point) => point.timestamp);
    let timestamp: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        timestamp = times.findLast((time) => time < handle.value) ?? handle.min;
        break;
      case "ArrowRight":
      case "ArrowUp":
        timestamp = times.find((time) => time > handle.value) ?? handle.max;
        break;
      case "Home":
        timestamp = handle.min;
        break;
      case "End":
        timestamp = handle.max;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.moveHandle(side, timestamp, chart.series);
  }

  protected startDrag(event: PointerEvent, side: Side): void {
    const chart = this.chart();
    const bounds = this.svg()?.nativeElement.getBoundingClientRect();
    if (event.button !== 0 || !chart || !bounds) {
      return;
    }
    // Without selecting text. That also keeps the focus where it is.
    event.preventDefault();
    const target = event.currentTarget;
    if (target instanceof HTMLElement) {
      target.focus({ preventScroll: true });
      target.setPointerCapture?.(event.pointerId);
    }
    const { left, width } = bounds;
    const x = side === "left" ? chart.fromX : chart.toX;
    const grabbedAt = event.clientX - (left + (x / TIME_SERIES_FRAME.width) * width);
    this.drag = {
      pointerId: event.pointerId,
      move: (clientX) => {
        const points = this.chart()?.points ?? [];
        const share = Math.max(0, Math.min(1, (clientX - grabbedAt - left) / width));
        const point = points[Math.min(points.length - 1, Math.floor(share * points.length))];
        if (point) {
          this.moveHandle(side, point.timestamp, chart.series);
        }
      },
    };
  }

  protected moveDrag(event: PointerEvent): void {
    if (this.drag?.pointerId === event.pointerId) {
      this.drag.move(event.clientX);
    }
  }

  protected endDrag(event: PointerEvent): void {
    if (this.drag?.pointerId === event.pointerId) {
      this.drag = null;
    }
  }

  /** The handles never pass each other. */
  private moveHandle(side: Side, timestamp: number, series: SessionUsageTimeSeries): void {
    const chart = this.chart();
    if (chart) {
      this.rangeChange.emit({
        series,
        start: side === "left" ? Math.max(chart.first, Math.min(timestamp, chart.to)) : chart.from,
        end: side === "right" ? Math.min(chart.last, Math.max(timestamp, chart.from)) : chart.to,
      });
    }
  }
}
