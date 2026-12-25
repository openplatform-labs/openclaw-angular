import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { registerUsageEnglish } from "@ui/i18n/locales/en-usage.ts";
import { watchAgentScope } from "@ui/lib/agents/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isMissingOperatorReadScopeError } from "@ui/lib/gateway-errors.ts";
import { GatewayPageBinding, type GatewayPageChange } from "@ui/lib/gateway-page-binding.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import { formatMissingOperatorReadScopeMessage } from "@ui/lib/permission-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { SessionUsageQuery } from "@ui/lib/sessions/usage.ts";
import { isUsageCacheIncomplete, resolveUsagePublication } from "@ui/pages/usage/cache-status.ts";
import type { SessionsUsageResult } from "@ui/pages/usage/data-types.ts";
import { createUsageExportRequest } from "@ui/pages/usage/export.ts";
import {
  createDefaultUsageDateRange,
  DEFAULT_USAGE_SESSION_SORT,
  toggleUsageRangeSelection,
} from "@ui/pages/usage/helpers.ts";
import { createProviderUsageLoader } from "@ui/pages/usage/provider-usage-load.ts";
import { UsageRefreshPolicy } from "@ui/pages/usage/refresh-policy.ts";
import { requestUsageSnapshot } from "@ui/pages/usage/request-usage-snapshot.ts";
import { loadUsageRouteData } from "@ui/pages/usage/route-loader.ts";
import {
  createUsageDetails,
  resolveUsageConversationTarget,
} from "@ui/pages/usage/usage-details.ts";
import type {
  CostDailyEntry,
  UsageDetailPresentation,
  UsageDisplayState,
  UsageFilterState,
  UsageRouteData,
  UsageSessionEntry,
} from "@ui/pages/usage/usage-state-types.ts";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { matchesUsageQuery, type UsageProjection } from "./usage-query-scope";
import { createUsageReport } from "./usage-report";

registerEnglishCatalog(registerUsageEnglish);

const DATE_DEBOUNCE_MS = 400;
const QUERY_DEBOUNCE_MS = 250;

type UsageQueryFilters = Omit<UsageFilterState, "selectedSessions">;
type UsageScopeFilters = Pick<UsageFilterState, "scope" | "creatorKey" | "timeZone">;
type LoadUsageOptions = {
  refreshSessionKey?: string;
  querySubmission?: boolean;
  /** Re-reads even when the present query already has a complete result. */
  refresh?: "manual" | "automatic";
};

export type UsageExportFormat = "json" | "sessions-csv" | "daily-csv";

const NO_SESSIONS: readonly UsageSessionEntry[] = [];
const NO_DAYS: readonly CostDailyEntry[] = [];

function initialFilters(): UsageQueryFilters {
  return {
    ...createDefaultUsageDateRange(),
    scope: "family",
    creatorKey: null,
    selectedDays: [],
    query: "",
    queryDraft: "",
    timeZone: "local",
  };
}

function initialDisplay(): UsageDisplayState {
  return {
    chartMode: "tokens",
    dailyChartMode: "by-provider",
    sessionSort: DEFAULT_USAGE_SESSION_SORT.sort,
    sessionSortDir: DEFAULT_USAGE_SESSION_SORT.sortDirection,
    contextExpanded: false,
    headerPinned: false,
  };
}

function initialDetailView(): UsageDetailPresentation {
  return {
    timeSeriesMode: "per-turn",
    timeSeriesBreakdownMode: "by-type",
    timeSeriesCursorStart: null,
    timeSeriesCursorEnd: null,
  };
}

/**
 * State and actions of the usage page. Provide it on the page component: creating it loads the
 * default range, destroying it cancels every request and timer.
 */
@Injectable()
export class UsagePageStore {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #navigation = inject(NavigationService);
  readonly #agentsList = storeSignal(
    this.#context.agents,
    () => this.#context.agents.state.agentsList,
    { equal: Object.is },
  );
  readonly #selectedAgentId = storeSignal(
    this.#context.agentSelection,
    () => this.#context.agentSelection.state.selectedId,
    { equal: Object.is },
  );

  /** Rises when the requests, policies or gateway below change; they are not signals. */
  readonly #revision = signal(0);
  readonly #notify = () => this.#revision.update((value) => value + 1);

  readonly #filters = signal(initialFilters());
  readonly #display = signal(initialDisplay());
  readonly #detailView = signal(initialDetailView());
  readonly #selectedKeys = signal<string[]>([]);
  readonly #selectedRow = signal<UsageSessionEntry | null>(null);
  readonly #offset = signal(0);
  readonly #agentId = signal<string | null>(null);
  readonly #snapshot = signal<{
    query: SessionUsageQuery;
    result: SessionsUsageResult | null;
  } | null>(null);
  readonly #error = signal<string | null>(null);
  readonly #latestRead = signal<{ query: SessionUsageQuery; querySubmission: boolean } | null>(
    null,
  );
  readonly #manualRefreshQuery = signal<SessionUsageQuery | null>(null);
  readonly #initialized = signal(false);
  readonly #dateTimer = signal<number | null>(null);

  #queryTimer: number | null = null;
  #acceptsRouteData = true;
  #readable = true;
  #connectionEpoch: object = {};
  #usageUpdatedAt = 0;
  readonly #acknowledgedFailures = new WeakSet<
    ReturnType<typeof resolveUsagePublication>["failures"][number]
  >();
  readonly #settledReads = new WeakSet<Promise<unknown>>();
  readonly #watchedReads = new WeakSet<Promise<unknown>>();

  readonly #query = computed((): SessionUsageQuery => {
    const filters = this.#filters();
    const display = this.#display();
    return {
      startDate: filters.startDate,
      endDate: filters.endDate,
      scope: filters.scope,
      timeZone: filters.timeZone,
      agentId: normalizeLowercaseStringOrEmpty(this.#agentId() ?? "") || undefined,
      creatorKey: filters.creatorKey ?? undefined,
      query: filters.query,
      selectedDays: filters.selectedDays,
      selectedSessions: this.#selectedKeys(),
      offset: this.#offset(),
      sort: display.sessionSort,
      sortDirection: display.sessionSortDir,
    };
  });

  readonly #refreshPolicy = new UsageRefreshPolicy({
    isSessionLoading: () => this.#isLoading(),
    isProviderLoading: () => this.#providerUsage.pending,
    reload: ({ sessions, provider, manual }) => {
      if (manual) {
        this.#usageUpdatedAt = this.#publication().updatedAt;
        this.#clearDateTimer();
      }
      return Promise.all([
        sessions &&
          this.#loadUsage({
            refreshSessionKey: manual ? this.#singleKey() : undefined,
            refresh: manual && this.#isManualRefreshPending() ? "manual" : "automatic",
          }),
        provider && this.#providerUsage.load(),
      ]).then(() => undefined);
    },
    onIncompleteUsageExhausted: this.#notify,
  });

  readonly #gateway = new GatewayPageBinding(this.#notify, {
    getGateway: () => this.#context.gateway,
    onIdentityChange: () => this.#resetForClientChange(),
    invalidateRequests: (change) => {
      if (change.snapshot.phase === "connected") {
        return;
      }
      this.#refreshPolicy.interrupt();
      this.#manualRefreshQuery.set(null);
      this.#usageRequest.reset();
      this.#providerUsage.cancel();
      this.#details.cancel();
    },
    onSnapshot: (change) => this.#handleGatewaySnapshot(change),
    onPageActivation: () => void this.#refreshPolicy.request("focus"),
  });

  readonly #usageRequest = createPageRequest(this.#notify, {
    task: async (
      args: {
        client: GatewayBrowserClient;
        query: SessionUsageQuery;
        refreshSessionKey?: string;
      },
      { signal: abort },
    ) => {
      this.#refreshPolicy.beginSessionsLoad();
      return {
        query: args.query,
        refreshSessionKey: args.refreshSessionKey,
        snapshot: await requestUsageSnapshot(args.client, args.query, abort),
      };
    },
    onComplete: ({ query, refreshSessionKey, snapshot }) => {
      const current = matchesUsageQuery(query, this.#query());
      if (current && snapshot.ok) {
        const result = snapshot.value;
        const refreshSummary = this.#snapshot()?.result?.updatedAt !== result.updatedAt;
        this.#snapshot.set({ query, result });
        this.#error.set(null);
        const sessionKey = this.#singleKey();
        if (sessionKey) {
          this.#selectedRow.update((row) => result.overview?.selectedRows[0] ?? row);
          this.#details.load(sessionKey, refreshSessionKey === sessionKey, refreshSummary);
        }
      } else if (current && !snapshot.ok) {
        this.#applyError(snapshot.error.cause);
      }
      this.#refreshPolicy.markSessionsLoaded(
        current && snapshot.ok && !this.#cacheIncomplete() ? Date.now() : null,
      );
      void this.#refreshPolicy.flushPending();
    },
    onError: (error) => {
      this.#applyError(error);
      this.#refreshPolicy.markSessionsLoaded(null);
      void this.#refreshPolicy.flushPending();
    },
  });

  readonly #exportRequest = createUsageExportRequest(
    this.#notify,
    this.#gateway,
    () => this.#query(),
    () => this.#resultFor("all"),
  );

  readonly #details = createUsageDetails(
    () => {
      this.#watchDetailReads();
      this.#notify();
    },
    this.#gateway,
    () => this.#query(),
    () => {
      const row = this.#selectedRow();
      const roster = this.#resultFor("roster")?.sessions ?? [];
      return row ? [...roster, row] : roster;
    },
    () =>
      this.#detailView.update((view) => ({
        ...view,
        timeSeriesCursorStart: null,
        timeSeriesCursorEnd: null,
      })),
  );

  readonly #providerUsage = createProviderUsageLoader({
    client: () => (this.#gateway.connected && this.#hasReadAccess() ? this.#gateway.client : null),
    epoch: () => this.#connectionEpoch,
    isCurrent: (epoch) => epoch === this.#connectionEpoch,
    onResult: () =>
      this.#refreshPolicy.markProviderLoaded(this.#providerUsage.incomplete ? null : Date.now()),
    onSettled: () => {
      void this.#refreshPolicy.flushPending();
      this.#notify();
    },
  });

  // Permission. While false, show deniedMessage instead of the page.
  readonly canRead = this.#observe(() => this.#hasReadAccess());
  readonly deniedMessage = computed(() => formatMissingOperatorReadScopeMessage("usage"));

  // Report.
  /** The report for exactly the present query, page and selection. */
  readonly result = computed(() => this.#resultFor("all"));
  /** Kept while days, paging or sorting change. */
  readonly calendarResult = computed(() => this.#resultFor("calendar"));
  /** Kept while the text query, paging or sorting change. */
  readonly filterOptionsResult = computed(() => this.#resultFor("filterOptions"));
  readonly loading = this.#observe(() => this.#isLoading());
  readonly manualRefreshPending = computed(() => this.#isManualRefreshPending());
  readonly querySubmitting = this.#observe(
    () =>
      (this.#filters().queryDraft.trim() !== "" || this.#latestRead()?.querySubmission === true) &&
      this.#isDraftQueryPending(),
  );
  readonly exporting = this.#observe(() => this.#exportRequest.pending);
  readonly error = this.#error.asReadonly();
  readonly partialNotice = computed(() => this.result()?.partial?.message ?? null);
  readonly cacheRefresh = this.#observe((): "complete" | "retrying" | "failed" =>
    this.#cacheIncomplete() ? (this.#refreshFailed() ? "failed" : "retrying") : "complete",
  );
  readonly sessions = computed(() => this.#resultFor("roster")?.sessions ?? NO_SESSIONS);
  readonly sessionPage = computed(() => this.#resultFor("roster")?.overview);
  readonly costDaily = computed(() => this.calendarResult()?.aggregates.costDaily ?? NO_DAYS);
  readonly filterOptions = computed(() => this.filterOptionsResult()?.overview?.filterOptions);
  readonly creatorOptions = computed(() => {
    const snapshot = this.#snapshot();
    return snapshot?.query.agentId === this.#query().agentId
      ? (snapshot?.result?.creatorOptions ?? [])
      : [];
  });
  /** Agents with usage, for the agent picker; some are no longer configured. */
  readonly reportedAgentIds = computed(
    () =>
      this.result()
        ?.sessions.map((entry) => entry.agentId)
        .filter((agentId): agentId is string => Boolean(agentId?.trim())) ?? [],
  );

  // Provider plans load and fail separately from the report.
  readonly providerUsage = this.#observe(() => this.#providerUsage.summary?.providers ?? []);
  readonly providerUsageUnavailable = this.#observe(() => this.#providerUsage.unavailable);
  readonly providerUsageStalled = this.#observe(
    () => this.#providerUsage.incomplete && this.#refreshPolicy.incompleteUsageExhausted,
  );

  // Choices.
  readonly filters = computed((): UsageFilterState => ({
    ...this.#filters(),
    selectedSessions: this.#selectedKeys(),
  }));
  readonly display = this.#display.asReadonly();
  readonly detailView = this.#detailView.asReadonly();

  // Details of a single selected session. Each part loads and fails separately.
  readonly selectedSession = this.#observe(() => this.#details.session.data ?? this.#selectedRow());
  readonly contextWeight = this.#observe(() => this.#details.session.data?.contextWeight);
  readonly contextStatus = this.#observe(() => this.#details.session.status);
  readonly contextPending = this.#observe(() => this.#isReadPending(this.#details.session.read));
  readonly timeSeries = this.#observe(() => this.#details.timeSeries.data);
  readonly timeSeriesStatus = this.#observe(() => this.#details.timeSeries.status);
  readonly timeSeriesPending = this.#observe(() =>
    this.#isReadPending(this.#details.timeSeries.read),
  );
  readonly sessionLogs = this.#observe(() => this.#details.sessionLogs.data);
  readonly sessionLogsStatus = this.#observe(() => this.#details.sessionLogs.status);
  readonly sessionLogsPending = this.#observe(() =>
    this.#isReadPending(this.#details.sessionLogs.read),
  );
  readonly #conversation = this.#observe(() => {
    this.#agentsList();
    this.#selectedAgentId();
    return resolveUsageConversationTarget(this.#context, this.#selectedRow());
  });
  readonly conversationHref = computed(() => this.#conversation()?.href ?? null);

  readonly report = createUsageReport(this);

  constructor() {
    this.#gateway.connect();
    const stopAgentScope = watchAgentScope((scopeId) => {
      if (this.#initialized() && this.#agentId() !== scopeId) {
        this.#agentId.set(scopeId);
        this.#patchFilters({ creatorKey: null });
        this.#clearSelectionsAndDetails();
        void this.#refreshPolicy.request("manual");
      }
    })(this.#context.agentSelection);
    const initialLoad = new AbortController();
    void this.#loadInitialRange(initialLoad.signal);
    inject(DestroyRef).onDestroy(() => {
      initialLoad.abort();
      stopAgentScope();
      this.#clearDateTimer();
      this.#clearQueryTimer();
      this.#refreshPolicy.dispose();
      this.#usageRequest.reset();
      this.#providerUsage.cancel();
      this.#details.cancel();
      this.#exportRequest.reset();
      this.#gateway.dispose();
    });
  }

  /** Reads the report, provider plans and open details again. Joins a running refresh. */
  async refresh(): Promise<void> {
    if (this.#isManualRefreshPending()) {
      return;
    }
    const query = this.#query();
    this.#manualRefreshQuery.set(query);
    for (const receipt of this.#publication().failures) {
      this.#acknowledgedFailures.add(receipt);
    }
    this.#notify();
    try {
      await this.#refreshPolicy.request("manual");
    } finally {
      if (this.#manualRefreshQuery() === query) {
        this.#manualRefreshQuery.set(null);
      }
    }
  }

  /** Both dates load at once; a single edited date waits for the other one. */
  changeDates(dates: Partial<Pick<UsageFilterState, "startDate" | "endDate">>): void {
    this.#error.set(null);
    this.#patchFilters(dates);
    this.#clearSelectionsAndDetails();
    this.#clearDateTimer();
    this.#acceptsRouteData = false;
    if (dates.startDate !== undefined && dates.endDate !== undefined) {
      void this.#loadUsage();
      return;
    }
    this.#usageRequest.reset();
    this.#dateTimer.set(
      window.setTimeout(() => {
        this.#clearDateTimer();
        void this.#loadUsage();
      }, DATE_DEBOUNCE_MS),
    );
  }

  changeScope(scope: Partial<UsageScopeFilters>): void {
    const filters = this.#filters();
    const next = { ...filters, ...scope };
    if (
      next.scope === filters.scope &&
      next.creatorKey === filters.creatorKey &&
      next.timeZone === filters.timeZone
    ) {
      return;
    }
    this.#patchFilters(scope);
    this.#clearSelectionsAndDetails();
    void this.#loadUsage();
  }

  changeQueryDraft(queryDraft: string): void {
    this.#patchFilters({ queryDraft });
    this.#clearQueryTimer();
    this.#queryTimer = window.setTimeout(() => {
      this.#queryTimer = null;
      this.applyQuery();
    }, QUERY_DEBOUNCE_MS);
  }

  applyQuery(): void {
    this.#clearQueryTimer();
    if (this.#isDraftQueryPending()) {
      return;
    }
    this.#patchFilters({ query: this.#filters().queryDraft });
    this.#offset.set(0);
    void this.#loadUsage({
      querySubmission: true,
      refresh: this.#error() === null ? undefined : "automatic",
    });
  }

  clearQuery(): void {
    this.#clearQueryTimer();
    this.#patchFilters({ queryDraft: "", query: "" });
    this.#loadFirstPage();
  }

  /** With extend, selects the displayed days between the last selected one and this one. */
  selectDay(day: string, extend: boolean, orderedDays: string[]): void {
    this.#changeSelectedDays(
      toggleUsageRangeSelection(this.#filters().selectedDays, day, orderedDays, extend, "toggle"),
    );
  }

  clearDays(): void {
    this.#changeSelectedDays([]);
  }

  /** Selecting the only selected session again clears the selection. */
  selectSession(key: string, extend: boolean, orderedKeys: string[]): void {
    const row =
      this.#resultFor("roster")?.sessions.find((session) => session.key === key) ??
      this.#resultFor("all")?.overview?.selectedRows.find((session) => session.key === key);
    this.#details.clear();
    this.#selectedKeys.update((selected) =>
      toggleUsageRangeSelection(selected, key, orderedKeys, extend, "replace"),
    );
    const selectedKey = this.#singleKey();
    this.#selectedRow.update((previous) => (selectedKey === undefined ? null : (row ?? previous)));
    void this.#loadUsage();
    if (selectedKey) {
      this.#details.load(selectedKey);
    }
  }

  clearSessions(): void {
    this.#selectedKeys.set([]);
    this.#selectedRow.set(null);
    this.#details.clear();
    void this.#loadUsage();
  }

  /** Clears the selected days and sessions. */
  clearSelections(): void {
    this.#clearSelectionsAndDetails();
    this.#loadFirstPage();
  }

  changePage(offset: number): void {
    this.#offset.set(offset);
    void this.#loadUsage();
  }

  changeDisplay(next: Partial<UsageDisplayState>): void {
    this.#display.update((display) => ({ ...display, ...next }));
    if (next.sessionSort !== undefined || next.sessionSortDir !== undefined) {
      this.#loadFirstPage();
    }
  }

  toggleHeaderPinned(): void {
    this.#display.update((view) => ({ ...view, headerPinned: !view.headerPinned }));
  }

  toggleContextExpanded(): void {
    this.#display.update((view) => ({ ...view, contextExpanded: !view.contextExpanded }));
  }

  changeTimeSeriesMode(timeSeriesMode: UsageDetailPresentation["timeSeriesMode"]): void {
    this.#detailView.update((view) => ({ ...view, timeSeriesMode }));
  }

  changeTimeSeriesBreakdown(
    timeSeriesBreakdownMode: UsageDetailPresentation["timeSeriesBreakdownMode"],
  ): void {
    this.#detailView.update((view) => ({ ...view, timeSeriesBreakdownMode }));
  }

  /**
   * Pass the series the range was drawn on: a drag that outlives it is ignored, because the
   * range would describe another timeline.
   */
  selectTimeSeriesRange(
    series: ReturnType<UsagePageStore["timeSeries"]>,
    start: number | null,
    end: number | null,
  ): void {
    if (this.#details.timeSeries.data === series) {
      this.#detailView.update((view) => ({
        ...view,
        timeSeriesCursorStart: start,
        timeSeriesCursorEnd: end,
      }));
    }
  }

  /** Downloads the present query. Failures appear as a toast. */
  export(format: UsageExportFormat): void {
    void this.#exportRequest.run(format);
  }

  openConversation(): void {
    const conversation = this.#conversation();
    if (conversation) {
      void this.#navigation.navigate("chat", conversation.options);
    }
  }

  #observe<T>(read: () => T) {
    return computed(() => {
      this.#revision();
      return read();
    });
  }

  async #loadInitialRange(abort: AbortSignal): Promise<void> {
    const { gateway, agentSelection } = this.#context;
    const data = await loadUsageRouteData(
      { gateway, agentSelection },
      {
        signal: abort,
        shouldRun: () => !abort.aborted,
        revalidating: false,
        location: { pathname: "/usage", search: "", hash: "" },
        deps: "",
        cause: "navigation",
      },
      {
        gateway,
        gatewaySnapshot: gateway.snapshot,
        agentId: agentSelection.state.scopeId,
        date: new Date(),
      },
    );
    if (abort.aborted) {
      return;
    }
    this.#applyRouteData(data);
    if (
      !this.#acceptsRouteData &&
      this.#gateway.client &&
      this.#gateway.connected &&
      !this.#isLoading()
    ) {
      void this.#loadUsage();
      void this.#providerUsage.load();
    }
  }

  #applyRouteData(data: UsageRouteData): void {
    this.#initialized.set(true);
    if (!this.#acceptsRouteData) {
      return;
    }
    if (!this.#gateway.isRouteDataCurrent(data)) {
      this.#acceptsRouteData = false;
      return;
    }
    const currentAgentId = this.#context.agentSelection.state.scopeId;
    if (data.query.agentId !== currentAgentId) {
      this.#agentId.set(currentAgentId);
      this.#clearSelectionsAndDetails();
      this.#resetProviderUsage();
      void this.#refreshPolicy.request("manual");
      return;
    }
    const { startDate, endDate, scope, timeZone, creatorKey } = data.query;
    this.#patchFilters({ startDate, endDate, scope, timeZone, creatorKey: creatorKey ?? null });
    this.#agentId.set(data.query.agentId);
    this.#snapshot.set({ query: this.#query(), result: data.result });
    this.#refreshPolicy.markSessionsLoaded(this.#cacheIncomplete() ? null : data.loadedAtMs);
    void this.#providerUsage.load();
    this.#error.set(data.error);
    const loadedAt = resolveUsagePublication(
      data.gatewaySnapshot.usagePublications,
      this.#query().agentId,
    ).updatedAt;
    if (this.#publication().committedAt > loadedAt) {
      void this.#refreshPolicy.request("publication");
    }
    void this.#refreshPolicy.flushPending();
  }

  #handleGatewaySnapshot(change: GatewayPageChange): void {
    if (!this.#gateway.connected || !this.#gateway.client) {
      return;
    }
    if (!this.#hasReadAccess()) {
      this.#readable = false;
      this.#clearQueryTimer();
      this.#filters.set(initialFilters());
      this.#display.set(initialDisplay());
      this.#detailView.set(initialDetailView());
      this.#resetForClientChange();
      return;
    }
    const accessRegained = !this.#readable;
    this.#readable = true;
    void this.#context.agents.ensureList();
    const publication = this.#publication();
    const usageCommitted = publication.committedAt > this.#usageUpdatedAt;
    this.#usageUpdatedAt = publication.updatedAt;
    if (change.identityChanged || change.becameConnected || accessRegained) {
      this.#connectionEpoch = {};
      if (this.#initialized()) {
        void this.#refreshPolicy.request("reconnect").then(() => this.#providerUsage.resume());
      }
    } else if (usageCommitted && this.#initialized()) {
      void this.#refreshPolicy.request("publication");
    }
    const sessionKey = this.#singleKey();
    if (change.becameAvailable && sessionKey) {
      const { timeSeries, sessionLogs, session } = this.#details;
      void timeSeries.recover(sessionKey);
      void sessionLogs.recover(sessionKey);
      void session.recover(sessionKey, true);
    }
  }

  #resetForClientChange(): void {
    this.#clearDateTimer();
    this.#manualRefreshQuery.set(null);
    this.#usageRequest.reset();
    if (this.#initialized()) {
      this.#acceptsRouteData = false;
    }
    this.#snapshot.set(null);
    this.#providerUsage.cancel();
    this.#resetProviderUsage();
    this.#error.set(null);
    this.#agentId.set(this.#context.agentSelection.state.scopeId);
    this.#patchFilters({ creatorKey: null });
    this.#clearSelectionsAndDetails();
  }

  #resetProviderUsage(): void {
    this.#providerUsage.reset();
    this.#refreshPolicy.resetPayload();
    this.#notify();
  }

  #loadUsage({ refreshSessionKey, querySubmission = false, refresh }: LoadUsageOptions = {}) {
    const client = this.#gateway.client;
    if (!client || !this.#gateway.connected || !this.#hasReadAccess()) {
      this.#refreshPolicy.markLoadDeferred();
      return Promise.resolve();
    }
    const query = this.#query();
    const pending = this.#usageRequest.pending ? this.#usageRequest.read : null;
    const latest = this.#latestRead();
    if (pending && refresh !== "manual" && latest && matchesUsageQuery(latest.query, query)) {
      return pending.then(() => undefined);
    }
    if (!refresh && this.#resultFor("all") && !this.#cacheIncomplete()) {
      this.#usageRequest.reset();
      return Promise.resolve();
    }
    this.#acceptsRouteData = false;
    this.#error.set(null);
    this.#latestRead.set({ query, querySubmission });
    return this.#usageRequest.run({ client, query, refreshSessionKey });
  }

  #loadFirstPage(): void {
    this.#offset.set(0);
    void this.#loadUsage();
  }

  #changeSelectedDays(selectedDays: string[]): void {
    this.#details.timeSeries.clear();
    this.#patchFilters({ selectedDays });
    const key = this.#singleKey();
    if (key) {
      void this.#details.timeSeries.load(key);
    }
    this.#loadFirstPage();
  }

  #clearSelectionsAndDetails(): void {
    this.#exportRequest.reset();
    this.#patchFilters({ selectedDays: [] });
    this.#selectedKeys.set([]);
    this.#selectedRow.set(null);
    this.#offset.set(0);
    this.#details.clear();
  }

  #patchFilters(next: Partial<UsageQueryFilters>): void {
    this.#filters.update((filters) => ({ ...filters, ...next }));
  }

  #clearDateTimer(): void {
    window.clearTimeout(this.#dateTimer() ?? undefined);
    this.#dateTimer.set(null);
  }

  #clearQueryTimer(): void {
    window.clearTimeout(this.#queryTimer ?? undefined);
    this.#queryTimer = null;
  }

  #applyError(error: unknown): void {
    const missingScope = isMissingOperatorReadScopeError(error);
    this.#error.set(
      missingScope
        ? formatMissingOperatorReadScopeMessage("usage")
        : formatUiError(error, "request failed"),
    );
    if (missingScope) {
      this.#snapshot.set(null);
    }
  }

  #resultFor(projection: UsageProjection): SessionsUsageResult | null {
    const snapshot = this.#snapshot();
    return snapshot && matchesUsageQuery(snapshot.query, this.#query(), projection)
      ? snapshot.result
      : null;
  }

  /** The selected session's key, when exactly one is selected. */
  #singleKey(): string | undefined {
    const keys = this.#selectedKeys();
    return keys.length === 1 ? keys[0] : undefined;
  }

  #isLoading(): boolean {
    return !this.#initialized() || this.#dateTimer() !== null || this.#usageRequest.pending;
  }

  #isManualRefreshPending(): boolean {
    const query = this.#manualRefreshQuery();
    return query !== null && matchesUsageQuery(query, this.#query());
  }

  #isDraftQueryPending(): boolean {
    const latest = this.#latestRead();
    return (
      this.#usageRequest.pending &&
      latest !== null &&
      matchesUsageQuery(latest.query, {
        ...this.#query(),
        query: this.#filters().queryDraft,
        offset: 0,
      })
    );
  }

  #hasReadAccess(): boolean {
    return hasOperatorReadAccess(this.#gateway.snapshot?.hello?.auth ?? null);
  }

  #cacheIncomplete(): boolean {
    return isUsageCacheIncomplete(
      this.#resultFor("all")?.cacheStatus,
      this.#resultFor("calendar")?.cacheStatus,
    );
  }

  #publication() {
    return resolveUsagePublication(
      this.#gateway.snapshot?.usagePublications,
      this.#query().agentId,
    );
  }

  #refreshFailed(): boolean {
    return this.#publication().failures.some((receipt) => !this.#acknowledgedFailures.has(receipt));
  }

  #watchDetailReads(): void {
    const { session, timeSeries, sessionLogs } = this.#details;
    for (const { read } of [session, timeSeries, sessionLogs]) {
      if (read && !this.#watchedReads.has(read)) {
        this.#watchedReads.add(read);
        void read.then(() => {
          this.#settledReads.add(read);
          this.#notify();
        });
      }
    }
  }

  #isReadPending(read: Promise<unknown> | null): boolean {
    return read !== null && !this.#settledReads.has(read);
  }
}
