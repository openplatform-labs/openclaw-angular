import { ChangeDetectionStrategy, Component, computed, inject, input, output } from "@angular/core";
import closeIcon from "@carbon/icons/es/close/16.js";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import {
  parseSessionLog,
  prepareUsageDateRange,
  usageSessionKeyLabel,
  usageSessionName,
} from "@ui/pages/usage/helpers.ts";
import { formatPartialCost, formatUsageTokens } from "@ui/pages/usage/metrics.ts";
import type { UsageSessionEntry } from "@ui/pages/usage/usage-state-types.ts";
import { I18nService } from "../../../core/i18n/i18n.service";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelRefreshStatus } from "../../../shared/panel/refresh-status";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { TimeSeries } from "../charts/time-series";
import { timeSeriesView } from "../charts/time-series.model";
import { UsagePageStore } from "../state/usage-page.store";
import { ContextPanel } from "./context-panel";
import { SessionSummary } from "./session-summary";
import type { IntervalLogs } from "./session-summary.model";

const TITLE_LENGTH = 50;

/** Everything that the page knows about one session: figures, timeline and context. */
@Component({
  selector: "app-usage-session-detail",
  imports: [
    Button,
    ContextPanel,
    IconButton,
    PanelRefreshStatus,
    SessionSummary,
    TimeSeries,
    TranslatePipe,
  ],
  template: `
    <div class="session-detail-header">
      <h2 class="session-detail-title">
        <span [attr.title]="title().full">{{ title().text }}</span>
        @if (stats().interval) {
          <span class="session-detail-indicator">{{ "usage.details.filtered" | t }}</span>
        }
      </h2>
      @if (session().usage) {
        <div class="session-detail-stats">
          <span
            ><strong>{{ stats().tokens }}</strong> {{ stats().unit }}{{ stats().suffix }}</span
          >
          <span
            ><strong>{{ stats().cost }}</strong
            >{{ stats().suffix }}</span
          >
        </div>
      }
      <div class="session-detail-actions">
        @if (store.conversationHref(); as href) {
          <a appButton kind="tertiary" [attr.href]="href" (click)="openConversation($event)">{{
            "usage.details.openConversation" | t
          }}</a>
        }
        <button
          appIconButton
          class="session-detail-close"
          [icon]="closeIcon"
          [label]="'usage.details.close' | t"
          (click)="close.emit()"
        ></button>
      </div>
    </div>
    @if (includedSessions() > 0) {
      <div class="usage-lineage-note">
        {{ "usage.scope.familyIncluded" | t: { count: "" + includedSessions() } }}
      </div>
    }
    <app-usage-session-summary
      [session]="session()"
      [intervalUsage]="series().interval"
      [intervalLogs]="intervalLogs()"
    />
    <app-usage-time-series
      [view]="series()"
      [status]="store.timeSeriesStatus()"
      [loading]="timelineLoading()"
      [mode]="store.detailView().timeSeriesMode"
      [breakdown]="store.detailView().timeSeriesBreakdownMode"
      (modeChange)="store.changeTimeSeriesMode($event)"
      (breakdownChange)="store.changeTimeSeriesBreakdown($event)"
      (rangeChange)="store.selectTimeSeriesRange($event.series, $event.start, $event.end)"
    />
    <app-panel-refresh-status
      class="usage-detail-error--interval-counts"
      [status]="store.sessionLogsStatus()"
      [errorMessage]="logsError()"
    />
    <app-usage-context-panel
      [weight]="store.contextWeight()"
      [status]="store.contextStatus()"
      [pending]="store.contextPending()"
      [usage]="session().usage"
      [expanded]="store.display().contextExpanded"
      (toggleExpanded)="store.toggleContextExpanded()"
    />
  `,
  styleUrl: "./session-detail.css",
  host: { class: "session-detail-panel" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDetail {
  readonly session = input.required<UsageSessionEntry>();
  readonly close = output();

  protected readonly store = inject(UsagePageStore);
  private readonly i18n = inject(I18nService);
  protected readonly closeIcon = closeIcon;

  protected readonly title = computed(() => {
    const session = this.session();
    const name = usageSessionName(session);
    const label = name ?? usageSessionKeyLabel(session.key);
    return label.length > TITLE_LENGTH
      ? { text: `${truncateUtf16Safe(label, TITLE_LENGTH)}…`, full: name }
      : { text: label, full: undefined };
  });
  /** Sessions that this one continues, whose usage is part of the figures. */
  protected readonly includedSessions = computed(() => {
    const session = this.session();
    return session.scope === "family" ? (session.includedSessionIds?.length ?? 0) : 0;
  });

  private readonly rangeFilters = computed(
    () => {
      const { startDate, endDate, selectedDays, timeZone } = this.store.filters();
      return { startDate, endDate, selectedDays, timeZone };
    },
    {
      equal: (a, b) =>
        a.startDate === b.startDate &&
        a.endDate === b.endDate &&
        a.selectedDays === b.selectedDays &&
        a.timeZone === b.timeZone,
    },
  );
  private readonly range = computed(() => prepareUsageDateRange(this.rangeFilters()));
  protected readonly series = computed(() => {
    this.i18n.locale();
    const status = this.store.timeSeriesStatus();
    return timeSeriesView({
      series: this.store.timeSeries() ?? null,
      failed: status.error !== null && !status.hasLoaded,
      presentation: this.store.detailView(),
      range: this.range(),
      usage: this.session().usage,
    });
  });
  protected readonly timelineLoading = computed(() => {
    const status = this.store.timeSeriesStatus();
    return !status.hasLoaded && (this.store.timeSeriesPending() || status.awaitingGateway);
  });

  protected readonly stats = computed(() => {
    this.i18n.locale();
    const { interval, intervalCostPartial } = this.series();
    const usage = this.session().usage;
    const shown = interval ?? usage;
    return {
      interval: interval !== null,
      suffix: interval ? ` ${this.i18n.t("usage.details.filtered")}` : "",
      tokens: formatUsageTokens(shown?.totalTokens ?? 0),
      unit: normalizeLowercaseStringOrEmpty(this.i18n.t("usage.metrics.tokens")),
      cost: formatPartialCost(
        shown?.totalCost ?? 0,
        interval ? intervalCostPartial : (usage?.missingCostEntries ?? 0) > 0,
      ),
    };
  });

  private readonly logs = computed(() => (this.store.sessionLogs() ?? []).map(parseSessionLog));
  protected readonly intervalLogs = computed((): IntervalLogs => {
    const { timeSeriesCursorStart: start, timeSeriesCursorEnd: end } = this.store.detailView();
    if (start === null || end === null) {
      return undefined;
    }
    if (!this.store.sessionLogsStatus().hasLoaded || !this.store.sessionLogs()) {
      return null;
    }
    const [from, to] = [Math.min(start, end), Math.max(start, end)];
    const { matches } = this.range();
    return this.logs().filter(({ log }) => {
      if (!(log.timestamp > 0)) {
        return true;
      }
      // Older transcripts have seconds.
      const timestamp = log.timestamp < 1e12 ? log.timestamp * 1000 : log.timestamp;
      return timestamp >= from && timestamp <= to && (!matches || matches(timestamp));
    });
  });
  protected readonly logsError = computed(() => {
    const { error } = this.store.sessionLogsStatus();
    return error
      ? this.i18n.t("usage.details.loadFailed", {
          detail: normalizeLowercaseStringOrEmpty(this.i18n.t("usage.details.intervalCounts")),
          error,
        })
      : undefined;
  });

  protected openConversation(event: MouseEvent): void {
    if (shouldHandleNavigationClick(event)) {
      event.preventDefault();
      this.store.openConversation();
    }
  }
}
