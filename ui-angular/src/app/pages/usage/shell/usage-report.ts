import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { CostBreakdown } from "../charts/cost-breakdown";
import { UsageCreators } from "../charts/creators";
import { DailyChart, type DaySelection } from "../charts/daily-chart";
import { UsageHeatmap } from "../charts/heatmap";
import { UsageInsights } from "../charts/insights";
import { SessionsGrid } from "../sessions/sessions-grid";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { UsagePageStore } from "../state/usage-page.store";

/**
 * Charts, rankings and sessions. While another query loads they stay mounted but hidden, so that
 * they come back with their scroll position and open lists.
 */
@Component({
  selector: "app-usage-report",
  imports: [
    CostBreakdown,
    DailyChart,
    SessionsGrid,
    SettingsGroup,
    UsageCreators,
    UsageHeatmap,
    UsageInsights,
  ],
  template: `
    @if (report.mountCharts()) {
      <app-settings-group>
        <div class="usage-trend-section">
          <app-usage-daily-chart
            [daily]="report.chartDaily()"
            [range]="range()"
            [metric]="store.display().chartMode"
            [breakdown]="store.display().dailyChartMode"
            [providers]="report.providerSeries()"
            [selectedDays]="store.filters().selectedDays"
            (daySelect)="selectDay($event)"
          />
          @if (report.mountAnalytics() && report.analytics().totals; as totals) {
            <app-usage-cost-breakdown [totals]="totals" [metric]="store.display().chartMode" />
          }
        </div>
      </app-settings-group>
    }
    @if (report.mountAnalytics()) {
      <app-usage-creators
        [groups]="report.aggregates().byCreator ?? []"
        [selectedKey]="store.filters().creatorKey"
        [metric]="store.display().chartMode"
        (creatorSelect)="store.changeScope({ creatorKey: $event })"
      />
      <app-usage-insights
        [totals]="report.analytics().totals"
        [aggregates]="report.aggregates()"
        [averages]="report.insightStats()"
        [hourlyMessages]="report.analytics().overview?.hourlyMessages ?? []"
        [hourlyErrors]="report.analytics().overview?.hourlyErrors ?? []"
      />
    }
    @if (report.mountCharts()) {
      <app-usage-heatmap
        [daily]="report.chartDaily()"
        [startDate]="store.filters().startDate"
        [endDate]="store.filters().endDate"
      />
    }
    @if (report.mountAnalytics()) {
      <app-usage-sessions-grid />
    }
  `,
  host: {
    "[hidden]": "!report.showAnalytics()",
    "[inert]": "!report.showAnalytics()",
  },
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: inherit;
    }

    :host([hidden]) {
      display: none;
    }

    /* Without people, or for a short range, there is nothing to leave room for. */
    :is(app-usage-creators, app-usage-heatmap):empty {
      display: none;
    }

    .usage-trend-section {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 18px;
      padding: var(--space-4);
    }

    app-usage-cost-breakdown {
      padding-top: 16px;
      border-top: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageReportView {
  protected readonly store = inject(UsagePageStore);
  protected readonly report = this.store.report;
  protected readonly range = computed(() => {
    const { startDate, endDate } = this.store.filters();
    return { startDate, endDate, complete: this.report.chartComplete() };
  });

  protected selectDay({ day, extend, days }: DaySelection): void {
    this.store.selectDay(day, extend, days);
  }
}
