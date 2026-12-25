import { isSessionRouteId } from "@ui/app-route-paths.ts";
import { pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { NativeGatewaysSnapshot } from "@ui/app/native-gateways.runtime.ts";
import { createSidebarNarrationLoader } from "@ui/components/app-sidebar-narration-loader.ts";
import { AppSidebarSessionNavigationElement } from "@ui/components/app-sidebar-session-navigation.ts";
import {
  loadStoredSidebarCatalogGrouping,
  sidebarSessionPagination,
  storeSidebarCatalogGrouping,
  type SidebarRecentSession,
} from "@ui/components/app-sidebar-session-types.ts";
import { loadSidebarPagination } from "@ui/components/session-data-events.ts";
import { SessionOrganizer } from "@ui/components/session-organizer.ts";
import { sidebarOnlineOrder } from "@ui/components/sidebar-online-state.ts";
import {
  captureSidebarSnapshotModel,
  isSidebarSnapshotSettled,
} from "@ui/components/sidebar-snapshot-capture.ts";
import type { SidebarSnapshotModel } from "@ui/components/sidebar-snapshot-model.ts";
import { createSidebarSnapshot } from "@ui/components/sidebar-snapshot.ts";
import { listSelectableAgents } from "@ui/lib/agents/display.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { CatalogProjectGrouping } from "@ui/lib/sessions/catalog-project-grouping.ts";
import { projectSessionGroupId } from "@ui/lib/sessions/grouping.ts";
import { showToast } from "@ui/lib/toast.ts";
import { CatalogMenuState } from "../catalogs/catalog-menu-state";
import { loadSidebarSessionCatalog } from "../catalogs/substitutes/session-catalog-loader";
import { createNoSidebarMenus, type SidebarMenusPort } from "./sidebar-menus-port";
import { SidebarPeoplePreferences, type SidebarPeople } from "./sidebar-people";
import type { SidebarHostElement } from "./sidebar-properties";
import { SidebarScroll } from "./sidebar-scroll";

declare global {
  interface Window {
    /** The macOS app sets this before the page loads. */
    __OPENCLAW_NATIVE_GATEWAYS__?: NativeGatewaysSnapshot;
  }
}

export type SidebarOwnerOptions = {
  menus?: SidebarMenusPort;
  /** Closes the card of a person. Returns whether one was open. */
  dismissPersonCard?: () => boolean;
};

/**
 * State and operations of the session list, without a view. The behaviour below this class is
 * the ui/src code; this replaces ui/src/components/app-sidebar-owner.tsx.
 *
 * The object mutates in place and calls its subscribers. `createSidebarSessions` drives it and
 * turns it into signals.
 */
export class SidebarOwner extends AppSidebarSessionNavigationElement {
  override readonly sessionOrganizer: SessionOrganizer = new SessionOrganizer(this, () =>
    this.invalidate(),
  );
  override readonly sidebarMenus: SidebarMenusPort;
  readonly catalogMenu: CatalogMenuState;
  readonly people = new SidebarPeoplePreferences(() => this.invalidate());
  peopleView?: Pick<SidebarPeople, "directory">;
  readonly snapshot = createSidebarSnapshot(this);
  readonly scroll = new SidebarScroll(this);
  readonly narrationLoader = createSidebarNarrationLoader(() =>
    this.isConnected ? this.narrationSyncInput() : null,
  );
  catalogProjectGrouping: CatalogProjectGrouping = loadStoredSidebarCatalogGrouping();
  catalogLoadFailed = false;

  readonly #dismissPersonCard: () => boolean;
  #catalogLoading: Promise<void> | undefined;

  constructor(
    context: ApplicationContext,
    host: SidebarHostElement,
    options: SidebarOwnerOptions = {},
  ) {
    super(context, host);
    const { menus, dismissPersonCard = () => false } = options;
    this.#dismissPersonCard = dismissPersonCard;
    this.sidebarMenus = menus ?? createNoSidebarMenus(new CatalogMenuState());
    this.catalogMenu = this.sidebarMenus.catalogMenu;
  }

  override get narration() {
    return this.narrationLoader.read();
  }

  get nativeGatewaySnapshot(): NativeGatewaysSnapshot | null {
    const snapshot = window.__OPENCLAW_NATIVE_GATEWAYS__;
    return snapshot && Array.isArray(snapshot.gateways) ? snapshot : null;
  }

  // Lifecycle

  override connectedCallback(): void {
    this.sidebarMenus.connect();
    this.sessionData.connect();
    this.snapshot.connect();
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    this.sidebarMenus.disconnect();
    this.sessionData.disconnect();
    this.#dismissPersonCard();
    this.narrationLoader.disconnect();
    super.disconnectedCallback();
    this.snapshot.disconnect();
  }

  protected override willUpdate(): void {
    super.willUpdate();
    const { context } = this;
    if (context.plugins.registryStatus === "complete") {
      this.sidebarPluginSnapshot = null;
    }
    if (this.sidebarMenus.agentMenuPosition !== null) {
      this.ensureAgentMenuIdentities();
      return;
    }
    const { client } = context.gateway.snapshot;
    if (!client || !pendingReconnectReply(client)) {
      this.#ensureAgentIdentities([this.expandedAgentId()]);
      return;
    }
    // After a reconnect the open chat loads first.
    void context.connectionBootstrap.run(
      this,
      async () => {
        if (
          this.isConnected &&
          this.context === context &&
          context.gateway.snapshot.client === client
        ) {
          this.#ensureAgentIdentities([this.expandedAgentId()]);
        }
      },
      { background: true },
    );
  }

  /** Opens the section, group and page that hide the selected session, once per selection. */
  override updated(): void {
    super.updated();
    const { sections } = this.zonedVisibleSections(this.visibleRootRows());
    const disclosure = this.sessionProjection.children;
    const { highlightedKey } = this.sidebarRouteSelection();
    for (const section of sections) {
      const row = section.rows.find(
        (candidate) =>
          candidate.key === disclosure.selectedRootKey && candidate.key !== highlightedKey,
      );
      if (!row) {
        continue;
      }
      const reveal = (id: string) => {
        if (disclosure.revealOnce(`section:${id}`) && this.collapsedSessionSections.has(id)) {
          this.sessionOrganizer.toggleSection(id);
        }
      };
      reveal(section.id);
      const category = row.category?.trim();
      if (this.sessionsNestProjectGroups && section.project && category) {
        reveal(projectSessionGroupId(section.project.path, category));
      }
      return;
    }
    this.catalogRenderer?.revealSidebarCatalogSelection(this, this.sidebarSessionCatalogs());
  }

  // Rows and sections

  /** Top-level sessions of the selected agent, or of all agents in roster mode. */
  visibleRootRows(): SidebarRecentSession[] {
    return this.selectedAgentSessionRows(this.getSessionNavigationState());
  }

  /** Whether a pinned session would also be in the list if it were not pinned. */
  isOrdinaryPinRoot(pin: SidebarRecentSession): boolean {
    if (pin.offPageRoot && !this.sessionInvolvingMeFilterActive) {
      return !this.catalogOnlySessionKeys()?.has(pin.key);
    }
    return this.visibleRootRows().some((row) => row.key === pin.key);
  }

  override shouldPublishSessionData(): boolean {
    this.snapshot.synchronize();
    return (
      !this.sidebarSnapshot &&
      this.sessionProjection.shouldPublishSessionData(this, {
        sections: () => this.zonedVisibleSections(this.visibleRootRows()).sections,
        tree: () => this.visibleSessionTreeInOrder(),
        catalogs: () => this.sidebarSessionCatalogs(),
        ownerOptions: () => this.ownerOptions,
      })
    );
  }

  sessionGroupWorkspace(): string | undefined {
    return this.activeChipAgent().agent?.workspace;
  }

  toggleSection(sectionId: string): void {
    if (!this.collapsedSessionSections.has(sectionId)) {
      this.sessionProjection.resetMembership(sectionId);
    }
    this.sessionOrganizer.toggleSection(sectionId);
  }

  // Paging

  visibleSessionLimit(sectionId: string): number {
    const { key, initialLimit, limits } = this.#pagination(sectionId);
    return limits.get(key) ?? initialLimit;
  }

  setVisibleSessionLimit(sectionId: string, limit: number): void {
    const { key, initialLimit, limits, roster } = this.#pagination(sectionId);
    if (limit < (limits.get(key) ?? initialLimit)) {
      this.sessionProjection.resetMembership(sectionId);
    } else if (
      !roster &&
      this.sessionData.sessionsResult?.hasMore &&
      !loadSidebarPagination.peek()
    ) {
      // The next page is likely wanted soon. A failure shows when it is asked for.
      void loadSidebarPagination().catch(() => undefined);
    }
    if (roster) {
      this.rosterVisibleSessionLimits = new Map(limits).set(key, limit);
      this.invalidate();
    } else {
      this.sessionData.setVisibleSessionLimit(key, limit);
    }
  }

  resetVisibleSessionLimit(sectionId: string): void {
    this.setVisibleSessionLimit(sectionId, this.#pagination(sectionId).initialLimit);
  }

  /** Loads the next page. Another agent, filter, grouping or connection retires the request. */
  async loadMoreSidebarSessions(requestedSections?: ReadonlySet<string>): Promise<void> {
    const { sessions } = this.context;
    const scope = sessions.captureConnectionScope();
    if (!scope || this.sessionData.sessionsLoading) {
      return;
    }
    const readSelection = () =>
      JSON.stringify([
        this.sessionData.sessionListQuery(this.expandedAgentId()),
        this.sidebarAgentsMode,
        this.effectiveSessionsGrouping(),
        this.sessionsShowCron,
      ]);
    const selection = readSelection();
    const isCurrent = () =>
      this.isConnected &&
      this.context.sessions === sessions &&
      sessions.isConnectionScopeCurrent(scope) &&
      readSelection() === selection;
    const paging = loadSidebarPagination.peek() ?? (await this.#loadPagination(isCurrent));
    if (paging && isCurrent() && !this.sessionData.sessionsLoading) {
      await paging.loadMoreSidebarSessions(this, isCurrent, requestedSections);
    }
  }

  async #loadPagination(isCurrent: () => boolean) {
    try {
      return await loadSidebarPagination();
    } catch {
      if (isCurrent()) {
        showToast({
          message: `${t("lazyView.errorTitle")} ${t("lazyView.genericSubtitle")}`,
          severity: "error",
        });
      }
      return undefined;
    }
  }

  #pagination(sectionId: string) {
    const roster = this.sidebarAgentsMode === "roster" && sectionId.startsWith("agent:");
    return {
      ...sidebarSessionPagination(this.effectiveSessionsGrouping(), sectionId),
      limits: roster ? this.rosterVisibleSessionLimits : this.sessionData.visibleSessionLimits,
      roster,
    };
  }

  // Catalogs

  listedSessionCatalogs() {
    return this.sidebarSessionCatalogs();
  }

  configuredMainKey(): string {
    return this.sessionMainKey();
  }

  setCatalogProjectGrouping(next: CatalogProjectGrouping): void {
    storeSidebarCatalogGrouping(next);
    this.catalogProjectGrouping = next;
    this.invalidate();
  }

  /** Loads what connects catalog rows with sessions. Until then a catalog shows its own rows. */
  loadCatalogRuntime(): Promise<void> {
    return (this.#catalogLoading ??= loadSidebarSessionCatalog().then(
      ({ memoizedSidebarCatalogRows, revealSidebarCatalogSelection }) => {
        this.catalogRenderer = { memoizedSidebarCatalogRows, revealSidebarCatalogSelection };
        this.catalogLoadFailed = false;
        this.invalidate();
      },
      () => {
        this.#catalogLoading = undefined;
        this.catalogLoadFailed = true;
        this.invalidate();
      },
    ));
  }

  // Agents

  selectableAgents() {
    return listSelectableAgents(this.context.agents.state.agentsList?.agents ?? []);
  }

  ensureAgentMenuIdentities(): void {
    this.#ensureAgentIdentities(this.selectableAgents().map((agent) => agent.id));
  }

  #ensureAgentIdentities(agentIds: readonly string[]): void {
    if (this.connected) {
      void this.context.agentIdentity.ensure(agentIds);
    }
  }

  // Menus

  override dismissTransientMenus(): boolean {
    const dismissedCard = this.#dismissPersonCard();
    return super.dismissTransientMenus() || dismissedCard;
  }

  toggleSessionMenu(session: SidebarRecentSession, trigger: HTMLElement): void {
    if (this.sidebarMenus.sessionMenu?.session.key === session.key) {
      this.sidebarMenus.closeSessionMenu();
      return;
    }
    const { right, bottom } = trigger.getBoundingClientRect();
    this.sidebarMenus.openSessionMenu(session, right, bottom + 4, trigger);
  }

  // Live activity lines

  narrationEnabled(): boolean {
    return (
      this.sidebarLiveActivity &&
      this.sidebarAgentsMode === "chip" &&
      this.navigationVisible &&
      !this.navigationCollapsed &&
      this.navigationView === "sessions" &&
      !this.contextualSidebar
    );
  }

  narrationSyncInput() {
    const gateway = this.context.gateway.snapshot;
    const enabled = this.narrationEnabled();
    return {
      enabled,
      connected: this.connected && gateway.phase === "connected",
      connectionIdentity: gateway.client,
      source: this.context.sessions,
      rows: enabled ? this.visibleSessionTreeInOrder() : [],
      openSessionKey: isSessionRouteId(this.activeRouteId) ? this.getRouteSessionKey() : "",
      agentId: this.selectedAgentIdForSessions(),
    };
  }

  // The sidebar saved by the previous visit, which shows until the live one has loaded

  sidebarSnapshotSettled(): boolean {
    return isSidebarSnapshotSettled(this);
  }

  captureSidebarSnapshot(): SidebarSnapshotModel | null {
    const rows = this.visibleRootRows();
    const { sections } = this.zonedVisibleSections(rows);
    return captureSidebarSnapshotModel(this, this.context, rows, sections);
  }

  restoreSidebarSnapshot(model: SidebarSnapshotModel): void {
    this.sidebarSnapshot = model;
    this.navigationView = model.navigationView;
    this.sessionOrganizer.collapsedSessionSections = new Set([
      ...model.collapsedSections,
      ...[...this.collapsedSessionSections].filter((id) => id.startsWith("project-category:")),
    ]);
    const rows = [...model.pinnedSessions, ...model.sections.flatMap((section) => section.rows)];
    for (const row of rows) {
      rows.push(...row.children);
    }
    this.sessionProjection.children.restore(rows);
    this.people.sortMode = model.peopleSortMode;
    this.people.statusFilter = model.peopleStatusFilter;
    this.people.presenceFilter = model.peoplePresenceFilter;
    sidebarOnlineOrder(this).restore(model.onlineUsers, new Map(model.onlineCounts));
  }

  /** Goes over to the live sidebar with the pins and the pages that the saved one showed. */
  releaseSidebarSnapshot(): void {
    const saved = this.sidebarSnapshot;
    if (!saved) {
      return;
    }
    const expanded = this.#sectionsExpandedSince(saved);
    const { sessionRows } = this.reconciledSidebarZone();
    this.pinnedSessions.seed(
      saved.pinnedSessions.flatMap(({ key }) => {
        const row = sessionRows.get(key);
        return row ? [row] : [];
      }),
    );
    if (saved.mode === "roster") {
      this.rosterVisibleSessionLimits = new Map([
        ...saved.sections.map(({ id, visibleLimit }) => {
          const { initialLimit } = sidebarSessionPagination("category", id);
          return [id, Math.max(initialLimit, visibleLimit)] as const;
        }),
        ...this.rosterVisibleSessionLimits,
      ]);
    } else if (saved.grouping) {
      const { grouping } = saved;
      this.sessionData.visibleSessionLimits = new Map([
        ...saved.sections.map(
          ({ id, visibleLimit }) =>
            [sidebarSessionPagination(grouping, id).key, visibleLimit] as const,
        ),
        ...this.sessionData.visibleSessionLimits,
      ]);
    }
    this.sidebarPluginSnapshot =
      this.context.plugins.registryStatus === "complete"
        ? null
        : { entries: saved.entries, plugins: saved.plugins };
    this.sidebarSnapshot = null;
    if (expanded.size > 0 && this.sessionData.sessionsResult?.hasMore) {
      void this.loadMoreSidebarSessions(expanded);
    }
  }

  clearSidebarSnapshot(): void {
    this.sidebarSnapshot = null;
    this.sidebarPluginSnapshot = null;
    this.sessionProjection.children.restore([]);
    sidebarOnlineOrder(this).clear();
    this.people.resetView();
    this.people.set("presenceFilter", "online");
  }

  /** Sections in which the user asked for more rows than the snapshot had. */
  #sectionsExpandedSince(saved: SidebarSnapshotModel): ReadonlySet<string> {
    const { grouping } = saved;
    if (saved.mode !== "chip" || !grouping) {
      return new Set();
    }
    return new Set(
      saved.sections
        .filter(({ id, visibleRowCount }) => {
          const { key } = sidebarSessionPagination(grouping, id);
          return (this.sessionData.visibleSessionLimits.get(key) ?? 0) > visibleRowCount;
        })
        .map(({ id }) => id),
    );
  }
}
