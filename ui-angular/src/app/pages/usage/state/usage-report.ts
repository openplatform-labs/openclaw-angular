import { computed, type Signal } from "@angular/core";
import { isUsageCacheIncomplete } from "@ui/pages/usage/cache-status.ts";
import type { SessionsUsageResult } from "@ui/pages/usage/data-types.ts";
import { usageThroughputStats, type UsageInsightStats } from "@ui/pages/usage/metrics.ts";
import { buildProviderSeries } from "@ui/pages/usage/provider-series.ts";
import type {
  CostDailyEntry,
  UsageAggregates,
  UsageFilterState,
  UsageSessionEntry,
  UsageTotals,
} from "@ui/pages/usage/usage-state-types.ts";

type UsageOverview = NonNullable<SessionsUsageResult["overview"]>;

export type UsageReportSource = {
  readonly loading: Signal<boolean>;
  readonly exporting: Signal<boolean>;
  readonly error: Signal<string | null>;
  readonly cacheRefresh: Signal<"complete" | "retrying" | "failed">;
  readonly filters: Signal<UsageFilterState>;
  readonly result: Signal<SessionsUsageResult | null>;
  readonly calendarResult: Signal<SessionsUsageResult | null>;
  readonly filterOptionsResult: Signal<SessionsUsageResult | null>;
  readonly sessions: Signal<readonly UsageSessionEntry[]>;
  readonly sessionPage: Signal<UsageOverview | undefined>;
  readonly selectedSession: Signal<UsageSessionEntry | null>;
  readonly costDaily: Signal<readonly CostDailyEntry[]>;
};

const NO_USAGE: UsageAggregates = {
  messages: { total: 0, user: 0, assistant: 0, toolCalls: 0, toolResults: 0, errors: 0 },
  tools: { totalCalls: 0, uniqueTools: 0, tools: [] },
  byModel: [],
  byProvider: [],
  byAgent: [],
  byChannel: [],
  daily: [],
};

/** Tells zero usage that was counted from usage the Gateway has not computed yet. */
export function usageOverviewState(
  data: {
    totals: UsageTotals | null;
    sessions: readonly UsageSessionEntry[];
    costDaily: readonly CostDailyEntry[];
    overview?: UsageOverview;
  },
  complete: boolean,
) {
  const awaitingUsage =
    !complete &&
    !data.totals?.totalTokens &&
    !data.totals?.totalCost &&
    !data.sessions.some(
      (session) =>
        session.usage?.computedAt !== undefined ||
        session.usage?.totalTokens ||
        session.usage?.totalCost,
    ) &&
    !data.costDaily.some((day) => day.totalTokens || day.totalCost);
  return {
    awaitingUsage,
    hasOverviewData:
      !awaitingUsage && Boolean(data.totals || data.sessions.length || data.costDaily.length),
    isEmpty:
      complete &&
      data.totals !== null &&
      data.sessions.length === 0 &&
      (data.overview?.unfilteredSessionCount ?? 0) === 0 &&
      (data.totals?.totalTokens ?? 0) === 0,
  };
}

/**
 * What the usage page shows for the present query, and what it keeps mounted but hidden while
 * another one loads.
 */
export function createUsageReport(page: UsageReportSource) {
  const overview = computed(() => page.result()?.overview);
  const totals = computed(() => page.result()?.totals ?? null);
  const aggregates = computed(() => page.result()?.aggregates ?? null);
  const state = computed(() =>
    usageOverviewState(
      {
        totals: totals(),
        sessions: page.sessions(),
        costDaily: page.costDaily(),
        overview: overview(),
      },
      page.cacheRefresh() === "complete",
    ),
  );
  const hasData = computed(() => state().hasOverviewData);
  const isEmpty = computed(() => state().isEmpty && !page.error());
  const showAnalytics = computed(() => hasData() && !isEmpty());

  const retained = page.filterOptionsResult;
  const analytics = computed(() => {
    const result = retained();
    return result
      ? {
          totals: result.totals,
          aggregates: result.aggregates,
          sessions: result.sessions,
          overview: result.overview,
        }
      : {
          totals: totals(),
          aggregates: aggregates(),
          sessions: page.sessions(),
          overview: overview(),
        };
  });
  const chartResult = computed(() => page.calendarResult() ?? retained());
  const chartsRetained = computed(() => {
    const result = chartResult();
    if (!result) {
      return false;
    }
    const retainedState = usageOverviewState(
      {
        totals: result.totals,
        sessions: result.sessions,
        costDaily: result.aggregates.costDaily ?? [],
        overview: result.overview,
      },
      !isUsageCacheIncomplete(result.cacheStatus, undefined),
    );
    return retainedState.hasOverviewData && !retainedState.isEmpty;
  });
  const activeAggregates = computed(() => analytics().aggregates ?? NO_USAGE);
  const displaySessionCount = computed(
    () =>
      overview()?.selectedSessionCount ??
      overview()?.total ??
      aggregates()?.sessionCount ??
      page.sessions().length,
  );

  return {
    /** Totals or rows exist for the present query. */
    hasData,
    /** The present query is complete and counted nothing. */
    isEmpty,
    /** Nothing to show yet, but an answer is on its way: show the skeleton. */
    showSkeleton: computed(
      () =>
        !hasData() &&
        (page.loading() || (state().awaitingUsage && page.cacheRefresh() === "retrying")),
    ),
    /** Charts and sessions are visible. While false, mounted sections stay hidden and inert. */
    showAnalytics,
    /** Keep the daily chart and heatmap mounted. */
    mountCharts: computed(() => showAnalytics() || chartsRetained()),
    /** Keep the breakdown, creators, insights and session list mounted. */
    mountAnalytics: computed(() => showAnalytics() || (chartsRetained() && retained() !== null)),

    /** Header totals, null while the present query has none. */
    displayTotals: computed(() => (hasData() ? totals() : null)),
    displaySessionCount,

    /** The report behind insights, creators and the session list, kept across text and paging. */
    analytics,
    aggregates: activeAggregates,
    totalSessions: computed(
      () =>
        analytics().overview?.total ??
        analytics().overview?.unfilteredSessionCount ??
        analytics().aggregates?.sessionCount ??
        analytics().sessions.length,
    ),
    selectedRows: computed(() => analytics().overview?.selectedRows ?? []),
    sessionPage: computed(() => retained()?.overview ?? page.sessionPage() ?? overview()),
    insightStats: computed((): UsageInsightStats => {
      const { overview: report, aggregates: measured } = analytics();
      const durationCount = report?.durationCount ?? 0;
      const { messages } = activeAggregates();
      return {
        durationCount,
        avgDurationMs: durationCount ? (report?.durationMs ?? 0) / durationCount : 0,
        ...usageThroughputStats(measured ?? {}, page.filters().selectedDays),
        errorRate: messages.total ? messages.errors / messages.total : 0,
      };
    }),
    providerSeries: computed(() => buildProviderSeries(analytics().aggregates?.modelDaily ?? [])),

    /** Calendar days, independent of the selected days. */
    chartDaily: computed(
      (): readonly CostDailyEntry[] => chartResult()?.aggregates.costDaily ?? page.costDaily(),
    ),
    /** False while days without usage may simply not be loaded. */
    chartComplete: computed(() => {
      const result = chartResult();
      return result
        ? !isUsageCacheIncomplete(result.cacheStatus, undefined)
        : page.cacheRefresh() === "complete";
    }),

    /** The session the detail panel describes; null without exactly one visible selection. */
    detailSession: computed(() => {
      const [key, ...others] = page.filters().selectedSessions;
      if (
        !showAnalytics() ||
        key === undefined ||
        others.length > 0 ||
        overview()?.selectedRowCount === 0
      ) {
        return null;
      }
      return page.selectedSession() ?? page.sessions().find((row) => row.key === key) ?? null;
    }),

    canExport: computed(() => {
      const idle = !page.exporting();
      const rows = overview()?.selectedRowCount ?? displaySessionCount();
      const days = page.costDaily().length;
      return {
        sessionsCsv: idle && rows > 0,
        dailyCsv: idle && days > 0,
        json: idle && !page.loading() && (rows > 0 || days > 0),
      };
    }),
  };
}

export type UsageReport = ReturnType<typeof createUsageReport>;
