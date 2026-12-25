import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from "@angular/core";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { personalSessionPinKeys } from "@ui/app-navigation.ts";
import { selectApplicationSession } from "@ui/app/agent-selection.ts";
import type { ApplicationContext, ApplicationNavigationOptions } from "@ui/app/context.ts";
import {
  captureSessionMutationScope,
  isSessionMutationScopeCurrent,
} from "@ui/components/session-mutation-scope.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { watchAgentScope } from "@ui/lib/agents/watch-agent-scope.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { observeState } from "@ui/lib/reactive/observe-state.ts";
import type { SessionMethodAccessRequest } from "@ui/lib/session-method-access.ts";
import type { SessionArchivedFilter, SessionListSnapshot } from "@ui/lib/sessions/index.ts";
import { filterSessionRows } from "@ui/lib/sessions/navigation.ts";
import {
  resolveSessionPreferredFaceForKey,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import { nextSessionSnoozeWakeAt } from "@ui/lib/sessions/session-snooze.ts";
import { normalizeSessionsGroupBy, type SessionsGroupBy } from "@ui/lib/sessions/table-grouping.ts";
import { getSafeLocalStorage } from "@ui/local-storage.ts";
import {
  sessionAgentId,
  sessionAgentIds,
  sessionAgentIdentityById,
  sessionPathAgentId,
  sessionTableNavigation,
} from "@ui/pages/sessions/agent-scope.ts";
import { createSessionsArchive } from "@ui/pages/sessions/archive-actions.ts";
import { createSessionGroups } from "@ui/pages/sessions/custom-groups.ts";
import { resolveSessionDeleteOutcome } from "@ui/pages/sessions/delete-outcome.ts";
import { buildSessionsListQuery, sessionRouteOptions } from "@ui/pages/sessions/list-query.ts";
import { createSessionsDialog } from "@ui/pages/sessions/page-dialog.ts";
import type { SessionsPageRequestScope } from "@ui/pages/sessions/request-scope.ts";
import { createSessionsRosterReadiness } from "@ui/pages/sessions/roster-readiness.ts";
import {
  reconcileSelectedSessions,
  updateSelectedSessions,
  type SessionDeleteRow,
} from "@ui/pages/sessions/selection.ts";
import { loadSessionDevices } from "@ui/pages/sessions/session-devices.ts";
import { createSessionsPageMenu } from "@ui/pages/sessions/sessions-page-menu.ts";
import { createSessionsPageMutations } from "@ui/pages/sessions/sessions-page-mutations.ts";
import { createTranscriptSearch } from "@ui/pages/sessions/transcript-search.ts";
import { createTimeout } from "../../../core/adapters/timers";
import { createVisibleTime } from "../../../core/adapters/visible-clock";
import { NavigationService } from "../../../core/routing/navigation.service";
import { storeSignal } from "../../../core/state/store-signal";
import { createPromiseState } from "./promise-state";
import { sessionManagementMenuState, type SessionsPageMenuProps } from "./session-menu-state";
import { SESSIONS_APPLICATION_CONTEXT } from "./sessions-context";
import {
  countActiveSessionFilters,
  DEFAULT_SESSION_FILTERS,
  emptySessionListMessage,
  isSessionListFiltered,
  limitSessionList,
  projectSessionList,
  sessionDeviceFilterOptions,
  sessionGroupByOptions,
  sessionGroupFilterOptions,
  sessionGroupLabel,
  sessionPersonFilterOptions,
  sortSessionRows,
  type SessionFilterValues,
  type SessionListGroup,
} from "./sessions-list-projection";
import type {
  SessionMenuAction,
  SessionsPageListBinding,
  SessionsPageState,
} from "./sessions-page.types";
import { openingLocation, sessionsRouteKey, type SessionsRouteData } from "./sessions-route";

registerSessionOrganizationEnglish();

const SEARCH_DEBOUNCE_MS = 200;
const GROUP_BY_STORAGE_KEY = "openclaw:sessions:group-by";
const LIST_STEP = 50;
const MAX_TIMEOUT_MS = 2_147_483_647;

function storedGroupBy(): SessionsGroupBy {
  const stored = getSafeLocalStorage()?.getItem(GROUP_BY_STORAGE_KEY);
  return stored ? normalizeSessionsGroupBy(stored) : "date";
}

/** State of the sessions page. Provide it on the page component, one instance per page. */
@Injectable()
export class SessionsPageStore {
  readonly #application = inject(SESSIONS_APPLICATION_CONTEXT);
  readonly #location = inject(NavigationService);

  #active = true;
  #epoch = 0;
  #lifetime = new AbortController();
  #deepLinkSessionKey: string | null = null;
  #listBinding: SessionsPageListBinding | undefined;
  #unsubscribeList: (() => void) | undefined;
  #listRequest: Promise<void> | undefined;
  #searchTimer: ReturnType<typeof setTimeout> | undefined;
  #appliedListResult: SessionsListResult | null | undefined;
  #appliedPending = "";
  #requestedPage: string | undefined;

  readonly #observation = observeState<SessionsPageState>({
    sortColumn: "updated",
    sortDir: "desc",
    groupBy: storedGroupBy(),
    visibleRows: LIST_STEP,
    result: null,
    roster: null,
    loading: false,
    refreshing: false,
    preparingArchivedDelete: false,
    error: null,
    ...DEFAULT_SESSION_FILTERS,
    statusFilter: "active",
    searchQuery: "",
    deviceOptions: [],
    ownerOptions: [],
    transcriptSearchQuery: "",
    selectedSessions: new Map<string, SessionDeleteRow>(),
    sessionMenu: null,
    sessionMenuWork: null,
    transcriptSearch: null,
  });
  readonly #state = this.#observation.state;
  readonly #rosterReadiness = createSessionsRosterReadiness(this.#state);

  readonly #captureScope = (options: Pick<SessionsPageRequestScope, "allowDeferred"> = {}) =>
    this.#captureRequestScope(options);
  readonly #isCurrent = (scope: SessionsPageRequestScope) =>
    this.#active && isSessionMutationScopeCurrent(this.#application, scope, this.#epoch);
  readonly #refresh = (scope: SessionsPageRequestScope) => this.#refreshList(scope);

  readonly #transcriptSearch = createTranscriptSearch({
    state: this.#state,
    captureScope: this.#captureScope,
    isCurrent: this.#isCurrent,
    listOptions: (scope) => ({ ...this.#listOptions(scope.context, ""), excludeSubagents: true }),
  });
  readonly #dialog = createSessionsDialog((error) => {
    if (this.#active) {
      this.#state.error = error;
    }
  });
  readonly #mutations = createSessionsPageMutations({
    application: this.#application,
    state: this.#state,
    captureScope: this.#captureScope,
    isCurrent: this.#isCurrent,
    refresh: this.#refresh,
    listOptions: (context) => this.#listOptions(context),
    reconcile: () => {
      const binding = this.#listBinding;
      if (binding) {
        this.#applyListSnapshot(binding, binding.sessions.listSnapshot(binding.query));
      }
    },
    onDeleted: (scope, requests, deleted) => {
      const outcome = resolveSessionDeleteOutcome(scope.context, requests, deleted, {
        selectedSessions: this.#state.selectedSessions,
        deepLinkSessionKey: this.#deepLinkSessionKey,
      });
      this.#state.selectedSessions = outcome.selectedSessions;
      this.#deepLinkSessionKey = outcome.deepLinkSessionKey;
      if (outcome.selection) {
        selectApplicationSession({
          selection: scope.context.agentSelection,
          gateway: scope.gateway,
          ...outcome.selection,
        });
      }
    },
  });
  readonly #archive = createSessionsArchive({
    captureScope: this.#captureScope,
    clearError: () => {
      this.#state.error = null;
    },
    isCurrent: this.#isCurrent,
    publishError: this.#mutations.publishError,
    refresh: this.#refresh,
    agentId: sessionAgentId,
  });
  readonly #groups = createSessionGroups({
    state: this.#state,
    customGroups: () => this.#application.sessions.state.groups,
    captureScope: this.#captureScope,
    isCurrent: this.#isCurrent,
    accessError: (scope) =>
      this.#mutations.accessError(scope, {
        method: "sessions.groups.create",
        requiredScope: "operator.write",
      }),
    patch: this.#mutations.patchSession,
    dialog: this.#dialog,
  });
  readonly #menu = createSessionsPageMenu({
    context: this.#application,
    state: this.#state,
    captureScope: this.#captureScope,
    isCurrent: this.#isCurrent,
    isActive: () => this.#active,
    groups: this.#groups,
    mutations: this.#mutations,
    archive: this.#archive.archive,
    rename: (row) => this.renameSession(row),
    refresh: this.#refresh,
    publishError: this.#mutations.publishError,
  });
  readonly #gateway = new GatewayPageBinding(
    () => {
      if (this.#active) {
        this.#bindList();
        this.#observation.invalidate();
      }
    },
    {
      getGateway: () => this.#application.gateway,
      onIdentityChange: ({ presentationChanged }) => {
        const binding = this.#listBinding;
        this.#appliedListResult = binding?.sessions.listSnapshot(binding.query).result;
        this.#state.result = null;
        this.#state.deviceOptions = [];
        this.#state.error = null;
        this.#clearSelection();
        if (presentationChanged) {
          this.#transcriptSearch.reset("");
          this.#deepLinkSessionKey = null;
        }
      },
      invalidateRequests: () => {
        if (this.#active) {
          this.#invalidatePageWork();
        }
      },
    },
  );

  readonly #pendingCommands = signal<ReadonlySet<object>>(new Set());
  readonly #pinnedCollapsed = signal(false);
  readonly #selecting = signal(false);
  readonly #openParents = signal<ReadonlySet<string>>(new Set());
  readonly #wakeRevision = signal(0);

  readonly #sessionsChanged = storeSignal(this.#application.sessions, () => undefined);
  readonly #gatewayChanged = storeSignal(this.#application.gateway, () => undefined);
  readonly #agentsChanged = storeSignal(this.#application.agents, () => undefined);
  readonly #identitiesChanged = storeSignal(this.#application.agentIdentity, () => undefined);
  readonly #scopeChanged = storeSignal(this.#application.agentSelection, () => undefined);
  readonly #navigationChanged = storeSignal(this.#application.navigation, () => undefined);
  readonly #pluginsChanged = storeSignal(this.#application.plugins, () => undefined);

  readonly result = this.#select("result");
  readonly loading = this.#select("loading");
  readonly refreshing = this.#select("refreshing");
  readonly preparingArchivedDelete = this.#select("preparingArchivedDelete");
  readonly error = this.#select("error");
  readonly statusFilter = this.#select("statusFilter");
  readonly searchQuery = this.#select("searchQuery");
  readonly sortColumn = this.#select("sortColumn");
  readonly sortDir = this.#select("sortDir");
  readonly visibleRows = this.#select("visibleRows");
  readonly selectedSessions = this.#select("selectedSessions");
  readonly transcriptSearchQuery = this.#select("transcriptSearchQuery");

  readonly filters = computed<SessionFilterValues>(
    () => {
      const state = this.#observation.read();
      return {
        activeMinutes: state.activeMinutes,
        limit: state.limit,
        includeGlobal: state.includeGlobal,
        includeUnknown: state.includeUnknown,
        deviceFilter: state.deviceFilter,
        groupFilter: state.groupFilter,
        ownerFilter: state.ownerFilter,
      };
    },
    {
      equal: (a, b) =>
        a.activeMinutes === b.activeMinutes &&
        a.limit === b.limit &&
        a.includeGlobal === b.includeGlobal &&
        a.includeUnknown === b.includeUnknown &&
        a.deviceFilter === b.deviceFilter &&
        a.groupFilter === b.groupFilter &&
        a.ownerFilter === b.ownerFilter,
    },
  );

  readonly commandPending = computed(() => this.#pendingCommands().size > 0);
  readonly errorMessage = computed(() => {
    const error = this.error();
    return error && !this.commandPending() ? formatUiError(error) : null;
  });

  readonly #rosterState = createPromiseState(this.#observation, (state) => state.roster);
  /** First list load of the current query is still running. */
  readonly rosterPending = computed(() => this.#rosterState().status === "pending");
  readonly rosterError = computed(() => {
    const roster = this.#rosterState();
    return roster.error === undefined ? null : formatUiError(roster.error);
  });
  readonly transcriptSearch = createPromiseState(
    this.#observation,
    (state) => state.transcriptSearch,
  );

  readonly agents = computed(() => {
    this.#agentsChanged();
    return this.#application.agents.state.agentsList?.agents ?? [];
  });
  readonly agentScopeId = computed(() => {
    this.#scopeChanged();
    return this.#application.agentSelection.state.scopeId;
  });
  readonly agentSelection = this.#application.agentSelection;
  readonly basePath = this.#application.basePath;
  readonly navigation = computed(() => {
    this.#trackContext();
    return sessionTableNavigation(this.#application);
  });
  readonly viewerProfileId = computed(() => {
    this.#gatewayChanged();
    return this.#application.gateway.snapshot.selfUser?.id ?? null;
  });
  readonly connected = computed(() => {
    this.#gatewayChanged();
    return this.#application.gateway.snapshot.phase === "connected";
  });
  readonly categoryCatalog = computed(() => {
    this.#sessionsChanged();
    return this.#application.sessions.state.groups;
  });
  readonly agentIdentityById = computed(() => {
    this.#identitiesChanged();
    const identities = this.#application.agentIdentity;
    return sessionAgentIdentityById(
      this.result()?.sessions ?? [],
      (agentId) => identities.get(agentId) ?? undefined,
    );
  });

  readonly personGroupingAvailable = computed(() => (this.result()?.owners?.length ?? 0) > 1);
  readonly #storedGroupBy = this.#select("groupBy");
  readonly groupBy = computed<SessionsGroupBy>(() =>
    this.personGroupingAvailable() || this.#storedGroupBy() !== "person"
      ? this.#storedGroupBy()
      : "none",
  );
  readonly selectedKeys = computed<ReadonlySet<string>>(
    () => new Set(this.selectedSessions().keys()),
  );

  readonly groupWriteDisabledReason = this.#disabledReason({
    method: "sessions.patch",
    requiredScope: "operator.write",
  });
  readonly groupCreateDisabledReason = this.#disabledReason({
    method: "sessions.groups.create",
    requiredScope: "operator.write",
  });
  readonly archiveDisabledReason = this.#disabledReason({
    method: "sessions.patch",
    params: { key: "", archived: true },
    sessionScope: true,
  });
  readonly deleteArchivedDisabledReason = this.#disabledReason({
    method: "sessions.delete",
    params: { key: "", archivedOnly: true, deleteTranscript: true },
  });
  readonly deleteSelectedDisabledReason = computed(() => {
    i18nRevision();
    this.#gatewayChanged();
    this.selectedSessions();
    return this.#mutations.selectedDeleteDisabledReason();
  });

  readonly #sidebarEntries = computed(() => this.navigation().personalSidebarEntries);
  readonly #gatewayTime = computed(() =>
    this.navigation().gatewayTimedPins ? this.result()?.ts : undefined,
  );
  readonly #pinRanks = computed(
    () => new Map([...personalSessionPinKeys(this.#sidebarEntries())].map((key, i) => [key, i])),
  );
  readonly #sortedRows = computed(() => {
    this.#wakeRevision();
    return sortSessionRows(this.result()?.sessions ?? [], {
      column: this.sortColumn(),
      direction: this.sortDir(),
      pinRanks: this.#pinRanks(),
      now: this.#gatewayTime() ?? Date.now(),
    });
  });
  readonly #visibleTime = createVisibleTime(60_000, { active: () => this.groupBy() === "date" });
  readonly #groupDay = computed(() =>
    this.groupBy() === "date" ? new Date(this.#visibleTime()).toDateString() : null,
  );
  readonly projection = computed(() => {
    this.#groupDay();
    i18nRevision();
    return projectSessionList(this.#sortedRows(), {
      groupBy: this.groupBy(),
      categoryCatalog: this.categoryCatalog(),
      agents: this.agents(),
      agentIdentityById: this.agentIdentityById(),
    });
  });
  readonly pinnedCollapsed = this.#pinnedCollapsed.asReadonly();
  /** What the list shows now: groups, their rows and subagents by root key. */
  readonly list = computed(() =>
    limitSessionList(this.projection(), this.visibleRows(), this.#pinnedCollapsed()),
  );
  readonly archivedCount = computed(() =>
    this.statusFilter() === "archived" ? this.projection().rootKeys.length : 0,
  );
  readonly hasMore = computed(() => {
    const result = this.result();
    return this.list().hiddenCount > 0 || Boolean(result?.hasMore && result.nextOffset != null);
  });
  readonly #nextPage = computed(() => {
    if (!this.hasMore()) {
      return undefined;
    }
    if (this.list().hiddenCount > 0) {
      return `held:${this.visibleRows()}`;
    }
    return this.refreshing() ? undefined : `remote:${this.result()?.nextOffset}`;
  });

  readonly activeFilterCount = computed(() => countActiveSessionFilters(this.filters()));
  readonly filtered = computed(() => isSessionListFiltered(this.filters(), this.searchQuery()));
  readonly groupFilterOptions = computed(() =>
    sessionGroupFilterOptions(this.categoryCatalog(), this.filters().groupFilter),
  );
  readonly deviceFilterOptions = computed(() =>
    sessionDeviceFilterOptions(this.#deviceOptions(), this.filters().deviceFilter),
  );
  readonly personFilterOptions = computed(() => sessionPersonFilterOptions(this.#ownerOptions()));
  readonly groupByOptions = computed(() => sessionGroupByOptions(this.personGroupingAvailable()));
  readonly #deviceOptions = this.#select("deviceOptions");
  readonly #ownerOptions = this.#select("ownerOptions");

  /** Loading rows before the first result. */
  readonly showSkeleton = computed(() => !this.result() && this.rosterPending());
  /** Message for a loaded list without rows, or null. */
  readonly emptyMessage = computed(() => {
    const empty =
      !this.hasMore() &&
      this.list().groups.every((group) => !group.collapsed && group.rows.length === 0);
    return this.result() && empty && !this.error() && !this.rosterPending() && !this.rosterError()
      ? emptySessionListMessage(this.filtered(), this.statusFilter())
      : null;
  });

  readonly selecting = this.#selecting.asReadonly();
  readonly openParents = this.#openParents.asReadonly();
  readonly allVisibleSelected = computed(() => {
    const keys = this.list().rootKeys;
    return keys.length > 0 && keys.every((key) => this.selectedKeys().has(key));
  });

  readonly #menuWork = createPromiseState(this.#observation, (state) => state.sessionMenuWork);
  /** The open row menu, or null. Pass its actions to runMenuAction. */
  readonly menu = computed(() => {
    i18nRevision();
    this.#observation.read();
    this.#sessionsChanged();
    this.#pluginsChanged();
    this.#trackContext();
    const menu = this.#menuProps();
    if (!menu) {
      return null;
    }
    const { row, menu: position, trigger, disabled, groups } = menu;
    const { status, value } = this.#menuWork();
    return {
      row,
      menu: position,
      trigger,
      disabled,
      groups,
      /** The row's worktree, once it is known. */
      work: status === "ready" ? value : null,
      ...sessionManagementMenuState(this.#application, row),
    };
  });

  constructor() {
    const opening = openingLocation();
    const scope = () => this.#application.agentSelection.state.scopeId;
    let routeKey = sessionsRouteKey(opening, scope());
    let stopScope = () => {};
    untracked(() => {
      stopScope = watchAgentScope(() => this.#changeAgentScope())(this.#application.agentSelection);
      this.#applyRouteData(sessionRouteOptions(opening));
      this.#gateway.connect();
    });
    effect(() => {
      if (this.#location.routeId() !== "sessions") {
        return;
      }
      const location = this.#location.location();
      const next = sessionsRouteKey(location, this.agentScopeId());
      if (next !== routeKey) {
        routeKey = next;
        untracked(() => this.setRouteData(sessionRouteOptions(location)));
      }
    });
    // The sidebar loads the groups too, but on a phone only once it is open.
    effect(() => {
      if (this.connected()) {
        const { connectionBootstrap, sessions } = this.#application;
        void untracked(() =>
          connectionBootstrap.run(sessions.groupsLoad, sessions.groupsLoad, { background: true }),
        );
      }
    });
    this.#wakeSnoozedPins();
    inject(DestroyRef).onDestroy(() => {
      this.#active = false;
      this.#rosterReadiness.dispose();
      this.#observation.dispose();
      stopScope();
      this.#unsubscribeList?.();
      this.#lifetime.abort();
      this.#clearSearchTimer();
      this.#dialog.abort();
      this.#gateway.dispose();
    });
  }

  setRouteData(data: SessionsRouteData): void {
    this.#applyRouteData(data);
    this.#bindList();
  }

  groupLabel(group: SessionListGroup): string | undefined {
    return sessionGroupLabel(group, this.groupBy());
  }

  refresh(): Promise<void> {
    return this.#refreshList();
  }

  setSearchQuery(query: string): void {
    this.#deepLinkSessionKey = null;
    this.#state.searchQuery = query;
    this.#clearSelection();
    this.#clearSearchTimer();
    if (this.#captureRequestScope()) {
      this.#searchTimer = setTimeout(() => {
        this.#searchTimer = undefined;
        this.#bindList();
      }, SEARCH_DEBOUNCE_MS);
    }
    this.#bindList();
  }

  setStatusFilter(statusFilter: SessionArchivedFilter): void {
    if (statusFilter === this.#state.statusFilter) {
      return;
    }
    this.#state.statusFilter = statusFilter;
    this.#clearSearchTimer();
    this.#clearSelection();
    this.#deepLinkSessionKey = null;
    this.#state.loading = true;
    this.#state.error = null;
    this.#navigateFilters();
    this.#bindList();
  }

  updateFilters(patch: Partial<SessionFilterValues>): void {
    const state = this.#state;
    const next = { ...untracked(this.filters), ...patch };
    const deviceChanged = state.deviceFilter !== next.deviceFilter;
    state.activeMinutes = next.activeMinutes;
    state.limit = next.limit;
    state.includeGlobal = next.includeGlobal;
    state.includeUnknown = next.includeUnknown;
    state.deviceFilter = next.deviceFilter;
    state.groupFilter = next.groupFilter;
    state.ownerFilter = next.ownerFilter;
    this.#clearSelection();
    this.#deepLinkSessionKey = null;
    if (deviceChanged) {
      this.#navigateFilters();
    }
    void this.#refreshList();
  }

  clearFilters(): void {
    this.#state.searchQuery = "";
    this.updateFilters(DEFAULT_SESSION_FILTERS);
  }

  /** Call when the filter panel opens. */
  async loadDevices(): Promise<void> {
    const scope = this.#captureRequestScope();
    if (!scope) {
      return;
    }
    const options = await loadSessionDevices(scope);
    if (this.#isCurrent(scope)) {
      this.#state.deviceOptions = options;
    }
  }

  setSort(column: "key" | "updated", direction: "asc" | "desc"): void {
    this.#state.sortColumn = column;
    this.#state.sortDir = direction;
  }

  setGroupBy(mode: SessionsGroupBy): void {
    this.#state.groupBy = mode;
    try {
      getSafeLocalStorage()?.setItem(GROUP_BY_STORAGE_KEY, mode);
    } catch {
      // The choice then lasts for this page only.
    }
  }

  togglePinned(): void {
    this.#pinnedCollapsed.update((collapsed) => !collapsed);
  }

  toggleSubagents(key: string): void {
    this.#openParents.update((current) => {
      const next = new Set(current);
      if (!next.delete(key)) {
        next.add(key);
      }
      return next;
    });
  }

  /** Reveals held rows first and then requests the next page. */
  showMore(): void {
    const { hiddenCount } = untracked(this.list);
    this.#requestedPage = untracked(this.#nextPage);
    this.#state.visibleRows += LIST_STEP;
    const binding = this.#listBinding;
    const { result, loading } = this.#state;
    if (hiddenCount === 0 && binding && result?.hasMore && result.nextOffset != null && !loading) {
      void this.#loadList(binding, { offset: result.nextOffset, append: true });
    }
  }

  /** showMore for a scroll observer. Requests each page once. */
  showMoreOnScroll(): void {
    const page = untracked(this.#nextPage);
    if (page !== undefined && !this.#state.loading && page !== this.#requestedPage) {
      this.showMore();
    }
  }

  startSelecting(): void {
    this.#selecting.set(true);
  }

  stopSelecting(): void {
    this.#selecting.set(false);
    this.#clearSelection();
  }

  toggleSelect(key: string): void {
    this.#updateSelection([key], "toggle");
  }

  selectKeys(keys: readonly string[]): void {
    this.#updateSelection(keys, "select");
  }

  deselectKeys(keys: readonly string[]): void {
    this.#updateSelection(keys, "deselect");
  }

  toggleSelectAllVisible(): void {
    if (untracked(this.allVisibleSelected)) {
      this.#clearSelection();
    } else {
      this.selectKeys(untracked(this.list).rootKeys);
    }
  }

  clearSelection(): void {
    this.#clearSelection();
  }

  deleteSelected(): Promise<void> {
    return this.#runCommand(this.#mutations.deleteSelected());
  }

  deleteAllArchived(): Promise<void> {
    return this.#runCommand(this.#mutations.deleteAllArchived());
  }

  assignCategory(key: string, category: string | null): Promise<void> {
    return this.#runCommand(this.#groups.assign(key, category));
  }

  async requestNewCategory(sessionKey?: string): Promise<void> {
    await this.#groups.create(sessionKey);
  }

  async archiveSession(row: GatewaySessionRow): Promise<void> {
    await this.#archive.archive(row);
  }

  async archiveSelected(): Promise<void> {
    const rows = (this.#state.result?.sessions ?? []).filter(
      (row) => this.#state.selectedSessions.get(row.key)?.sessionId === row.sessionId,
    );
    if ((await this.#archive.archiveMany(rows)) === "completed" && this.#active) {
      this.stopSelecting();
    }
  }

  async renameSession(row: GatewaySessionRow): Promise<void> {
    await this.#dialog.rename(
      row,
      this.#captureRequestScope({ allowDeferred: true }),
      this.#isCurrent,
      (scope, patch) =>
        this.#mutations.patchSession(row.key, patch, scope, row.sessionId, { sessionScope: true }),
    );
  }

  openMenu(
    row: GatewaySessionRow,
    position: { x: number; y: number },
    trigger: HTMLElement | null = null,
  ): void {
    this.#menu.open(row, position, trigger);
  }

  closeMenu(): void {
    this.#menu.close();
  }

  runMenuAction(action: SessionMenuAction): void {
    const track = (completion: Promise<unknown> | void) => {
      if (completion) {
        void this.#runCommand(completion);
      }
    };
    const completion = untracked(() => this.#menuProps())?.onAction(action, track);
    // A move reports itself once a destination is chosen.
    if (action.kind !== "move-session") {
      track(completion);
    }
  }

  setTranscriptSearchQuery(query: string): void {
    this.#transcriptSearch.update(query);
  }

  runTranscriptSearch(): Promise<void> {
    return this.#transcriptSearch.run();
  }

  clearTranscriptSearch(): void {
    this.#transcriptSearch.reset("");
  }

  openTranscriptMessage(options: ApplicationNavigationOptions): void {
    this.#application.navigate("chat", options);
  }

  openSession(sessionKey: string): void {
    const face = resolveSessionPreferredFaceForKey(this.#application, sessionKey);
    const target = sessionNavigationTarget({
      context: this.#application,
      face,
      sessionKey,
      agentId: sessionPathAgentId(sessionKey, this.#application),
      preferenceDerivedFace: true,
    });
    this.#application.navigate(face, target.options);
  }

  #menuProps(): SessionsPageMenuProps | null {
    return this.#menu.props();
  }

  #select<K extends keyof SessionsPageState>(key: K) {
    return computed(() => this.#observation.read()[key]);
  }

  #disabledReason(request: SessionMethodAccessRequest) {
    return computed(() => {
      i18nRevision();
      this.#gatewayChanged();
      return this.#mutations.disabledReason(request);
    });
  }

  #trackContext(): void {
    this.#gatewayChanged();
    this.#agentsChanged();
    this.#scopeChanged();
    this.#navigationChanged();
  }

  async #runCommand(completion: Promise<unknown>): Promise<void> {
    const command = {};
    const epoch = this.#epoch;
    this.#pendingCommands.update((pending) => new Set(pending).add(command));
    try {
      await completion;
    } catch (error) {
      if (this.#active && this.#epoch === epoch) {
        this.#state.error = error;
      }
    } finally {
      this.#pendingCommands.update((pending) => {
        const next = new Set(pending);
        return next.delete(command) ? next : pending;
      });
    }
  }

  #clearSelection(): void {
    this.#state.selectedSessions = new Map();
  }

  #updateSelection(keys: readonly string[], mode: "select" | "toggle" | "deselect"): void {
    this.#state.selectedSessions = updateSelectedSessions(
      this.#state.selectedSessions,
      this.#state.result?.sessions ?? [],
      [...keys],
      mode,
    );
  }

  #changeAgentScope(): void {
    this.#retireOperations();
    this.#transcriptSearch.reset();
    if (!this.#deepLinkSessionKey) {
      this.#clearSelection();
      this.#clearSearchTimer();
    }
    this.#bindList();
  }

  #retireOperations(): void {
    this.#lifetime.abort();
    this.#lifetime = new AbortController();
    this.#epoch += 1;
    this.#mutations.retire();
    this.#pendingCommands.set(new Set());
    this.#menu.close();
  }

  #invalidatePageWork(): void {
    this.#retireOperations();
    this.#clearSearchTimer();
    this.#listRequest = undefined;
    this.#rosterReadiness.retire();
    this.#transcriptSearch.reset();
    this.#state.loading = false;
    this.#state.refreshing = false;
  }

  #captureRequestScope(
    options: Pick<SessionsPageRequestScope, "allowDeferred"> = {},
  ): SessionsPageRequestScope | null {
    if (!this.#active) {
      return null;
    }
    const context = this.#application;
    const { gateway } = context;
    const client = this.#gateway.gateway === gateway ? this.#gateway.client : null;
    if (!client || gateway.snapshot.client !== client) {
      return null;
    }
    const { signal } = this.#lifetime;
    if (options.allowDeferred) {
      return captureSessionMutationScope(context, {
        epoch: this.#epoch,
        signal,
        allowDeferred: true,
        selectedAgentId: context.agentSelection.state.selectedId ?? "",
      });
    }
    return this.#gateway.connected
      ? { epoch: this.#epoch, signal, context, gateway, sessions: context.sessions, client }
      : null;
  }

  #applyRouteData(data: SessionsRouteData): void {
    const state = this.#state;
    state.statusFilter = data.statusFilter;
    state.deviceFilter = data.deviceFilter ?? null;
    if (data.linkedSessionKey || this.#deepLinkSessionKey) {
      state.activeMinutes = DEFAULT_SESSION_FILTERS.activeMinutes;
      state.limit = DEFAULT_SESSION_FILTERS.limit;
      state.includeGlobal = true;
      state.includeUnknown = Boolean(data.linkedSessionKey);
    }
    if (data.linkedSessionKey) {
      state.searchQuery = "";
      this.#clearSelection();
    }
    this.#deepLinkSessionKey = data.linkedSessionKey;
  }

  #listOptions(context: ApplicationContext, search = this.#state.searchQuery) {
    return buildSessionsListQuery(
      context.agentSelection.state.scopeId,
      this.#state,
      this.#deepLinkSessionKey,
      search,
    );
  }

  #bindList(refreshMissing = true): SessionsPageListBinding | undefined {
    if (!this.#active) {
      return undefined;
    }
    const state = this.#state;
    const { sessions, gateway } = this.#application;
    const query = this.#listOptions(this.#application);
    const key = JSON.stringify(query);
    const transcriptKey = JSON.stringify(this.#listOptions(this.#application, ""));
    const current = this.#listBinding;
    let binding = current;
    if (!binding || binding.sessions !== sessions || binding.key !== key) {
      if (current?.sessions === sessions && sessions.listSnapshot(current.query).loading) {
        void this.#loadList(current);
      }
      this.#unsubscribeList?.();
      this.#unsubscribeList = undefined;
      if (current?.sessions !== sessions || current.transcriptKey !== transcriptKey) {
        this.#transcriptSearch.reset();
      }
      state.result = null;
      state.error = null;
      this.#clearSelection();
      state.visibleRows = LIST_STEP;
      this.#requestedPage = undefined;
      binding = { sessions, query, key, transcriptKey };
      this.#listBinding = binding;
      this.#appliedListResult = undefined;
      this.#rosterReadiness.restart(this.#captureRequestScope() !== null);
    }
    if (this.#unsubscribeList) {
      return binding;
    }
    state.loading = gateway.snapshot.phase === "connected";
    if (
      !this.#captureRequestScope() ||
      this.#searchTimer !== undefined ||
      this.#listRequest !== undefined
    ) {
      return binding;
    }
    const bound = binding;
    const apply = (snapshot: SessionListSnapshot) => this.#applyListSnapshot(bound, snapshot);
    const stopList = sessions.subscribeList(bound.query, apply);
    const stopArchiveVisibility = sessions.subscribe(() =>
      apply(sessions.listSnapshot(bound.query)),
    );
    this.#unsubscribeList = () => {
      stopList();
      stopArchiveVisibility();
    };
    const snapshot = sessions.listSnapshot(bound.query);
    apply(snapshot);
    if (refreshMissing && (!snapshot.result || snapshot.loading)) {
      void this.#loadList(bound);
    }
    return bound;
  }

  #applyListSnapshot(binding: SessionsPageListBinding, snapshot: SessionListSnapshot): void {
    const application = this.#application;
    const state = this.#state;
    if (this.#listBinding !== binding || application.sessions !== binding.sessions) {
      return;
    }
    this.#rosterReadiness.update(snapshot.loading, snapshot.error);
    const result = snapshot.result;
    if (!result) {
      return;
    }
    const isLifecyclePending = (row: Pick<GatewaySessionRow, "key" | "sessionId">) =>
      binding.sessions.archiveVisibility(row.key) === "pending" ||
      (state.statusFilter === "archived" && this.#mutations.isRestoring(row));
    const pending = String(result.sessions.filter(isLifecyclePending).map(({ key }) => key));
    if (result !== this.#appliedListResult || pending !== this.#appliedPending) {
      this.#appliedListResult = result;
      this.#appliedPending = pending;
      const shown = filterSessionRows(result, {
        archivedFilter: state.statusFilter,
        isHidden: isLifecyclePending,
      });
      state.result = shown;
      if (!state.ownerFilter && result.owners) {
        state.ownerOptions = result.owners;
      }
      void application.agentIdentity.ensure(sessionAgentIds(shown?.sessions ?? []));
    }
    if (!snapshot.loading && !snapshot.error && state.result && state.selectedSessions.size > 0) {
      state.selectedSessions = reconcileSelectedSessions(
        state.selectedSessions,
        state.result.sessions,
        (row) =>
          binding.sessions.deletionState(
            row.key,
            sessionAgentId(row.key, application),
            row.sessionId,
          ) === "pending" || isLifecyclePending(row),
      );
    }
  }

  async #refreshList(scope = this.#captureRequestScope()): Promise<void> {
    if (!scope) {
      return;
    }
    this.#clearSearchTimer();
    const binding = this.#bindList(false);
    if (!binding || binding.sessions !== scope.sessions || !this.#isCurrent(scope)) {
      return;
    }
    this.#state.error = null;
    await this.#loadList(binding, { force: true });
    if (this.#isCurrent(scope) && this.#listBinding === binding) {
      this.#applyListSnapshot(binding, binding.sessions.listSnapshot(binding.query));
    }
  }

  #loadList(
    binding: SessionsPageListBinding,
    options: { force?: boolean; offset?: number; append?: boolean } = {},
  ): Promise<void> {
    if (this.#listRequest) {
      if (options.force && this.#unsubscribeList) {
        void binding.sessions.refreshList({ ...binding.query, ...options });
      }
      return this.#listRequest;
    }
    if (!this.#captureRequestScope()) {
      return Promise.resolve();
    }
    const completion = createDeferredCore<void>();
    const pending: Promise<void> = completion.promise.finally(() => {
      if (this.#listRequest !== pending) {
        return;
      }
      this.#listRequest = undefined;
      this.#state.refreshing = false;
      this.#bindList();
    });
    this.#listRequest = pending;
    this.#state.refreshing = true;
    completion.resolve(binding.sessions.refreshList({ ...binding.query, ...options }));
    return pending;
  }

  #clearSearchTimer(): void {
    clearTimeout(this.#searchTimer);
    this.#searchTimer = undefined;
  }

  #navigateFilters(): void {
    const { statusFilter, deviceFilter } = this.#state;
    const search = new URLSearchParams();
    if (statusFilter !== "active") {
      search.set("status", statusFilter);
    }
    if (deviceFilter) {
      search.set("device", deviceFilter);
    }
    this.#application.navigate("sessions", search.size ? { search: `?${search}` } : undefined);
  }

  /** A pin whose snooze ends returns to the pinned group without a new list result. */
  #wakeSnoozedPins(): void {
    const timer = createTimeout(() => this.#wakeRevision.update((revision) => revision + 1));
    effect(() => {
      this.#wakeRevision();
      const ranks = this.#pinRanks();
      const rows =
        this.#gatewayTime() === undefined
          ? (this.result()?.sessions ?? []).filter((row) => ranks.has(row.key) && !row.archived)
          : [];
      const now = Date.now();
      const next = nextSessionSnoozeWakeAt(rows, now);
      if (next === null) {
        timer.cancel();
      } else {
        timer.schedule(Math.min(MAX_TIMEOUT_MS, Math.max(0, next - now + 1)));
      }
    });
  }
}
