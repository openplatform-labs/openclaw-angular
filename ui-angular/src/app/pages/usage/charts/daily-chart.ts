import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from "@angular/core";
import {
  formatAnalysisCost,
  formatDayLabel,
  formatFullDate,
  formatTotalCost,
  formatUsageTokens,
} from "@ui/pages/usage/metrics.ts";
import type { ProviderSeries } from "@ui/pages/usage/provider-series.ts";
import type { CostDailyEntry } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { injectProviderCatalog } from "../../../shared/model/provider-presentation";
import { mediaQuery } from "../../../shared/settings-kit/media-query";
import {
  chartCalendar,
  chartSeries,
  type DailyBreakdown,
  dayValue,
  formatAxisCost,
  niceCeiling,
  type UsageChartRange,
  type UsageMetric,
} from "./daily-chart.model";

export type DaySelection = {
  readonly day: string;
  /** Extends the selection up to this day. */
  readonly extend: boolean;
  /** Every day of the chart, in its order. */
  readonly days: string[];
};

const sameDates = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((date, index) => date === b[index]);

/** Usage per day as stacked bars. Each bar is a button that selects its day. */
@Component({
  selector: "app-usage-daily-chart",
  imports: [TranslatePipe],
  templateUrl: "./daily-chart.html",
  styleUrl: "./daily-chart.css",
  host: { class: "daily-chart-compact" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DailyChart {
  readonly daily = input.required<readonly CostDailyEntry[]>();
  readonly range = input.required<UsageChartRange>();
  readonly metric = input.required<UsageMetric>();
  readonly breakdown = input.required<DailyBreakdown>();
  readonly providers = input<readonly ProviderSeries[]>([]);
  readonly selectedDays = input<readonly string[]>([]);
  readonly daySelect = output<DaySelection>();

  private readonly i18n = inject(I18nService);
  private readonly providerCatalog = injectProviderCatalog();
  private readonly narrow = mediaQuery("(max-width: 360px)");
  protected readonly active = signal<number | null>(null);

  private readonly calendar = computed(() => chartCalendar(this.daily(), this.range()));
  private readonly days = computed(() => this.calendar().days);
  protected readonly dates = computed(() => this.days().map((day) => day.date), {
    equal: sameDates,
  });
  /** Apart from the values, because formatting a year of dates is slow. */
  private readonly labels = computed(() => {
    this.i18n.locale();
    const dates = this.dates();
    const every = Math.max(1, Math.ceil(dates.length / (this.narrow() ? 5 : 7)));
    return dates.map((date, index) => ({
      full: formatFullDate(date),
      short: index % every === 0 ? formatDayLabel(date) : "",
    }));
  });
  protected readonly rangeLabel = computed(() => {
    this.i18n.locale();
    const { startDate, endDate } = this.range();
    return `${formatFullDate(startDate)} – ${formatFullDate(endDate)}`;
  });

  private readonly series = computed(() =>
    chartSeries({
      days: this.days(),
      metric: this.metric(),
      breakdown: this.breakdown(),
      providers: this.providers(),
      providerLabel: this.providerCatalog.displayLabel,
    }),
  );
  private readonly totals = computed(() => {
    const series = this.series();
    return this.dates().map((_, index) =>
      series.reduce((sum, entry) => sum + (entry.values[index] ?? 0), 0),
    );
  });
  private readonly scale = computed(() => niceCeiling(Math.max(...this.totals(), 0)));
  protected readonly axis = computed(() => {
    this.i18n.locale();
    const scale = this.scale();
    return [scale, scale / 2, 0].map((value) =>
      this.metric() === "tokens" ? formatUsageTokens(value) : formatAxisCost(value, scale),
    );
  });

  protected readonly bars = computed(() => {
    const [days, totals, series, labels] = [
      this.days(),
      this.totals(),
      this.series(),
      this.labels(),
    ];
    const { pending } = this.calendar();
    const selected = new Set(this.selectedDays());
    const scale = this.scale();
    return days.map((day, index) => {
      const total = totals[index] ?? 0;
      const label = labels[index];
      return {
        date: day.date,
        shortLabel: label?.short ?? "",
        name: `${label?.full ?? day.date}: ${this.description(day, pending.has(day.date))}`,
        selected: selected.has(day.date),
        faded: selected.size > 0 && !selected.has(day.date),
        pending: pending.has(day.date),
        empty: !total,
        height: `${scale > 0 ? Number(((total / scale) * 100).toFixed(2)) : 0}%`,
        segments: series.flatMap(({ id, color, values }) => {
          const value = values[index] ?? 0;
          return value > 0 ? [{ id, color, value }] : [];
        }),
      };
    });
  });

  protected readonly legend = computed(() => {
    const series = this.series();
    if (series.length < 2) {
      return [];
    }
    const total = this.totals().reduce((sum, value) => sum + value, 0);
    const known =
      this.range().complete &&
      (this.metric() === "tokens" || !this.days().some((day) => day.missingCostEntries > 0));
    return series
      .map(({ id, label, color, values }) => ({
        id,
        label,
        color,
        share: total > 0 ? values.reduce((sum, value) => sum + value, 0) / total : 0,
      }))
      .toSorted((a, b) => b.share - a.share)
      .map((entry) => ({
        ...entry,
        percent: known ? `${(entry.share * 100).toFixed(entry.share < 0.1 ? 1 : 0)}%` : "",
      }));
  });

  protected readonly tip = computed(() => {
    const index = this.active();
    const day = index === null ? undefined : this.days()[index];
    if (index === null || !day) {
      return null;
    }
    this.i18n.locale();
    const series = this.series();
    const position = (index + 0.5) / this.days().length;
    return {
      title: `${this.labels()[index]?.full ?? day.date} · ${
        this.calendar().pending.has(day.date)
          ? this.i18n.t("usage.daily.pending")
          : this.metric() === "cost"
            ? formatTotalCost(day)
            : formatUsageTokens(dayValue(day, "tokens"))
      }`,
      left: `${position * 100}%`,
      transform: `translateX(${position < 0.15 ? "-10%" : position > 0.85 ? "-90%" : "-50%"})`,
      rows:
        series.length > 1
          ? series.flatMap(({ id, label, color, values }) => {
              const value = values[index] ?? 0;
              return value > 0 ? [{ id, label, color, value: this.measure(value) }] : [];
            })
          : [],
    };
  });

  protected select(event: MouseEvent | KeyboardEvent, day: string): void {
    this.daySelect.emit({ day, extend: event.shiftKey, days: [...this.dates()] });
  }

  /** Here and not as a click, which would not say whether Shift was held. */
  protected keydown(event: KeyboardEvent, day: string): void {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.select(event, day);
    }
  }

  private measure(value: number): string {
    return this.metric() === "tokens" ? formatUsageTokens(value) : formatAnalysisCost(value);
  }

  private description(day: CostDailyEntry, pending: boolean): string {
    if (pending) {
      return this.i18n.t("usage.daily.pending");
    }
    const unit = this.i18n.t("usage.metrics.tokens").toLowerCase();
    return `${formatUsageTokens(day.totalTokens)} ${unit}, ${formatTotalCost(day)}`;
  }
}
