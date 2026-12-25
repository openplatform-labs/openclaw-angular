import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { buildPeakErrorHours, type UsageInsightStats } from "@ui/pages/usage/metrics.ts";
import type { UsageAggregates, UsageTotals } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { injectProviderCatalog } from "../../../shared/model/provider-presentation";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { InsightList } from "./insight-list";
import { insightRankings, insightStats, peakErrorDays } from "./insights.model";

/** Key figures and rankings of the selected usage. */
@Component({
  selector: "app-usage-insights",
  imports: [InsightList, SettingsSection, Tooltip, TranslatePipe],
  template: `
    @if (stats(); as stats) {
      <app-settings-section [heading]="'usage.overview.title' | t">
        <div class="usage-overview-layout">
          <div class="usage-summary-grid">
            @for (stat of stats; track stat.id) {
              <div
                class="usage-summary-card"
                [class]="stat.tone ? 'usage-summary-card--' + stat.tone : ''"
              >
                <div class="usage-summary-title">
                  <span>{{ stat.label }}</span>
                  @if (stat.hint) {
                    <button
                      #hint
                      type="button"
                      class="usage-summary-hint"
                      [id]="'usage-summary-hint-' + stat.id"
                      [attr.aria-label]="stat.label"
                      [appTooltip]="stat.hint"
                      [appTooltipOptions]="{ openOnClick: true }"
                      (click)="hint.focus()"
                    >
                      ?
                    </button>
                  }
                </div>
                <div
                  class="usage-summary-value"
                  [class]="stat.tone ?? ''"
                  [class.usage-summary-value--compact]="stat.compact"
                >
                  {{ stat.value }}
                </div>
                <div class="usage-summary-sub">{{ stat.sub }}</div>
              </div>
            }
          </div>
          <div class="usage-insights-grid">
            @for (ranking of rankings(); track ranking.id) {
              <app-usage-insight-list
                [heading]="ranking.heading"
                [items]="ranking.items"
                [emptyText]="ranking.emptyText"
              />
            }
            <app-usage-insight-list
              [heading]="'usage.overview.peakErrorDays' | t"
              [items]="errorDays()"
              [emptyText]="'usage.overview.noErrorData' | t"
              [error]="true"
            />
            <app-usage-insight-list
              [heading]="'usage.overview.peakErrorHours' | t"
              [items]="errorHours()"
              [emptyText]="'usage.overview.noErrorData' | t"
              [error]="true"
            />
          </div>
        </div>
      </app-settings-section>
    }
  `,
  styleUrl: "./insights.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageInsights {
  readonly totals = input.required<UsageTotals | null>();
  readonly aggregates = input.required<UsageAggregates>();
  readonly averages = input.required<UsageInsightStats>();
  readonly hourlyMessages = input<readonly number[]>([]);
  readonly hourlyErrors = input<readonly number[]>([]);

  private readonly i18n = inject(I18nService);
  private readonly providers = injectProviderCatalog();
  protected readonly stats = computed(() => {
    this.i18n.locale();
    const totals = this.totals();
    return totals && insightStats(totals, this.aggregates(), this.averages());
  });
  protected readonly rankings = computed(() => {
    this.i18n.locale();
    return insightRankings(this.aggregates(), this.providers.displayLabel);
  });
  protected readonly errorDays = computed(() => {
    this.i18n.locale();
    return peakErrorDays(this.aggregates().daily);
  });
  protected readonly errorHours = computed(() => {
    this.i18n.locale();
    return buildPeakErrorHours([...this.hourlyMessages()], [...this.hourlyErrors()]);
  });
}
