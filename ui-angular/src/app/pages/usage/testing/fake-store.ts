import { computed, type Provider, signal } from "@angular/core";
import { completePanelRefresh } from "@ui/components/panel-refresh-status-state.ts";
import type {
  SessionLogEntry,
  UsageDetailPresentation,
  UsageDisplayState,
  UsageFilterState,
  UsageSessionEntry,
  UsageTotals,
} from "@ui/pages/usage/usage-state-types.ts";
import type { SessionUsageTimeSeries } from "@openclaw-src/shared/session-usage-timeseries-types.ts";
import type { SessionUsageCreator } from "@openclaw-src/shared/usage-types.ts";
import { vi } from "vitest";
import { type UsagePageStore, UsagePageStore as Store } from "../state/usage-page.store";

export const FILTERS: UsageFilterState = {
  startDate: "2026-08-01",
  endDate: "2026-08-07",
  scope: "family",
  creatorKey: null,
  selectedDays: [],
  selectedSessions: [],
  query: "",
  queryDraft: "",
  timeZone: "utc",
};

export const DISPLAY: UsageDisplayState = {
  chartMode: "tokens",
  dailyChartMode: "total",
  sessionSort: "tokens",
  sessionSortDir: "desc",
  contextExpanded: false,
  headerPinned: false,
};

type SessionPage = ReturnType<UsagePageStore["report"]["sessionPage"]>;

/** The store as the views see it, with values that a spec sets directly. */
export function fakeStore() {
  const filters = signal(FILTERS);
  const display = signal(DISPLAY);
  const detailView = signal<UsageDetailPresentation>({
    timeSeriesMode: "per-turn",
    timeSeriesBreakdownMode: "total",
    timeSeriesCursorStart: null,
    timeSeriesCursorEnd: null,
  });
  const sessions = signal<readonly UsageSessionEntry[]>([]);
  const selectedRows = signal<readonly UsageSessionEntry[]>([]);
  const totalSessions = signal<number | undefined>(undefined);
  const queryWarnings = signal<string[]>([]);
  const changeFilters = (next: Partial<UsageFilterState>) =>
    filters.update((current) => ({ ...current, ...next }));
  const store = {
    filters,
    display,
    detailView,
    loading: signal(false),
    manualRefreshPending: signal(false),
    querySubmitting: signal(false),
    exporting: signal(false),
    error: signal<string | null>(null),
    partialNotice: signal<string | null>(null),
    cacheRefresh: signal<ReturnType<UsagePageStore["cacheRefresh"]>>("complete"),
    result: computed(() => ({
      aggregates: {},
      overview: { queryWarnings: queryWarnings(), selectedRows: sessions() },
    })),
    sessions,
    sessionPage: signal<SessionPage>(undefined),
    creatorOptions: signal<SessionUsageCreator[]>([]),
    filterOptions: signal<ReturnType<UsagePageStore["filterOptions"]>>(undefined),
    filterOptionsResult: signal(null),
    timeSeries: signal<SessionUsageTimeSeries | null>(null),
    timeSeriesStatus: signal(completePanelRefresh()),
    timeSeriesPending: signal(false),
    sessionLogs: signal<SessionLogEntry[] | null>(null),
    sessionLogsStatus: signal(completePanelRefresh()),
    contextWeight: signal<UsageSessionEntry["contextWeight"]>(undefined),
    contextStatus: signal(completePanelRefresh()),
    contextPending: signal(false),
    conversationHref: signal<string | null>(null),
    reportedAgentIds: signal<string[]>([]),
    refresh: vi.fn(async () => undefined),
    export: vi.fn(),
    changeDates: vi.fn(changeFilters),
    changeScope: vi.fn(changeFilters),
    changeQueryDraft: vi.fn((queryDraft: string) => changeFilters({ queryDraft })),
    applyQuery: vi.fn(),
    clearQuery: vi.fn(() => changeFilters({ query: "", queryDraft: "" })),
    clearDays: vi.fn(),
    clearSelections: vi.fn(),
    toggleHeaderPinned: vi.fn(() =>
      display.update((current) => ({ ...current, headerPinned: !current.headerPinned })),
    ),
    changeDisplay: vi.fn((next: Partial<UsageDisplayState>) =>
      display.update((current) => ({ ...current, ...next })),
    ),
    toggleContextExpanded: vi.fn(() =>
      display.update((current) => ({ ...current, contextExpanded: !current.contextExpanded })),
    ),
    changeTimeSeriesMode: vi.fn((timeSeriesMode: UsageDetailPresentation["timeSeriesMode"]) =>
      detailView.update((view) => ({ ...view, timeSeriesMode })),
    ),
    changeTimeSeriesBreakdown: vi.fn(),
    selectTimeSeriesRange: vi.fn((_series: unknown, start: number | null, end: number | null) =>
      detailView.update((view) => ({
        ...view,
        timeSeriesCursorStart: start,
        timeSeriesCursorEnd: end,
      })),
    ),
    selectSession: vi.fn(),
    clearSessions: vi.fn(),
    changePage: vi.fn(),
    openConversation: vi.fn(),
    report: {
      hasData: signal(false),
      displayTotals: signal<UsageTotals | null>(null),
      displaySessionCount: signal(0),
      canExport: signal({ sessionsCsv: true, dailyCsv: true, json: true }),
      analytics: computed(() => ({ sessions: sessions() })),
      selectedRows,
      sessionPage: signal<SessionPage>(undefined),
      totalSessions: computed(() => totalSessions() ?? sessions().length),
      detailSession: signal<UsageSessionEntry | null>(null),
    },
  };
  const providers: Provider[] = [{ provide: Store, useValue: store }];
  return { ...store, selectedRows, totalSessions, queryWarnings, providers };
}

/** An application without agents, seen by one reader. */
export function gatewayContext(viewerId = "viewer") {
  const subscribe = () => () => undefined;
  return {
    gateway: { snapshot: { selfUser: { id: viewerId } }, subscribe },
    agents: { state: { agentsList: null }, subscribe },
    agentSelection: { state: { selectedId: null, scopeId: null }, subscribe },
  };
}
