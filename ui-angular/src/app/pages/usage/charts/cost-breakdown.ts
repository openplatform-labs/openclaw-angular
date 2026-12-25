import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { formatAnalysisCost, formatTotalCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageTotals } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { UsageMetric } from "./daily-chart.model";
import { TOKEN_CATEGORIES } from "./token-categories";

/** What the tokens or the cost of the range consist of, as one bar with a legend. */
@Component({
  selector: "app-usage-cost-breakdown",
  imports: [TranslatePipe],
  template: `
    <h3 class="cost-breakdown-header">{{ headingKey() | t }}</h3>
    <div class="cost-breakdown-bar">
      @for (part of parts(); track part.className) {
        <div
          class="cost-segment"
          [class]="part.className"
          [style.width]="part.width"
          [attr.title]="part.label + ': ' + part.value"
        ></div>
      }
    </div>
    <div class="cost-breakdown-legend">
      @for (part of parts(); track part.className) {
        <span class="legend-item">
          <span class="legend-dot" [class]="part.className"></span>{{ part.label }} {{ part.value }}
        </span>
      }
    </div>
    <div class="cost-breakdown-total">{{ "usage.breakdown.total" | t }}: {{ total() }}</div>
  `,
  styleUrls: ["./token-colors.css", "./cost-breakdown.css"],
  host: { class: "cost-breakdown cost-breakdown-compact" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CostBreakdown {
  readonly totals = input.required<UsageTotals>();
  readonly metric = input.required<UsageMetric>();

  private readonly i18n = inject(I18nService);
  protected readonly headingKey = computed(() =>
    this.metric() === "tokens"
      ? "usage.breakdown.tokensByType"
      : // What is missing counts per entry, so no single type can be called unpriced.
        this.totals().missingCostEntries > 0
        ? "usage.breakdown.knownCostByType"
        : "usage.breakdown.costByType",
  );
  protected readonly parts = computed(() => {
    this.i18n.locale();
    const totals = this.totals();
    const tokens = this.metric() === "tokens";
    const total = tokens ? totals.totalTokens || 1 : totals.totalCost || 0;
    return TOKEN_CATEGORIES.map(({ key, costKey, className, labelKey }) => {
      const value = tokens ? totals[key] : totals[costKey] || 0;
      return {
        className,
        label: this.i18n.t(labelKey),
        value: tokens ? formatUsageTokens(value) : formatAnalysisCost(value),
        width: `${(total === 0 ? 0 : (value / total) * 100).toFixed(1)}%`,
      };
    });
  });
  protected readonly total = computed(() => {
    this.i18n.locale();
    return this.metric() === "tokens"
      ? formatUsageTokens(this.totals().totalTokens)
      : formatTotalCost(this.totals());
  });
}
