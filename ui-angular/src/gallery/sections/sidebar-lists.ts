import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  signal,
  type Type,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { NgComponentOutlet } from "@angular/common";
import type { PresenceEntry } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { SidebarRecentSession } from "@ui/components/app-sidebar-session-types.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import type { PortalsModel } from "../../app/pages/portals/state/portals-model";
import { PortalsSidebarSource } from "../../app/pages/portals/state/portals-sidebar-source.service";
import { createCardsContext } from "../../app/shared/cards/testing/cards-context";
import { sidebarSession } from "../../app/shared/session-view/testing/sidebar-session";
import type { CatalogGroupsHost } from "../../app/shell/sidebar/catalogs/catalog-groups-host";
import { CatalogMenuState } from "../../app/shell/sidebar/catalogs/catalog-menu-state";
import type {
  CatalogHostView,
  CatalogPageView,
  CatalogRowView,
  CatalogView,
} from "../../app/shell/sidebar/catalogs/catalog-view-model";
import { SessionCatalogGroups } from "../../app/shell/sidebar/catalogs/session-catalog-groups";
import { SidebarCatalogMenu } from "../../app/shell/sidebar/catalogs/sidebar-catalog-menu";
import { SIDEBAR_HOST } from "../../app/shell/sidebar/frame/sidebar-context";
import { SidebarPeoplePreferences } from "../../app/shell/sidebar/session-data/sidebar-people";
import { SidebarScroll } from "../../app/shell/sidebar/session-data/sidebar-scroll";
import type { RenderableSessionSection } from "../../app/shell/sidebar/sessions/session-list-host";
import { AppSidebarOnline } from "../../app/shell/sidebar/views/app-sidebar-online";
import { AutomationsFilter } from "../../app/shell/sidebar/views/automations-filter";
import { PortalPinLink } from "../../app/shell/sidebar/views/portal-pin-link";
import { SidebarAgentRoster } from "../../app/shell/sidebar/views/sidebar-agent-roster";
import { SidebarAutomations } from "../../app/shell/sidebar/views/sidebar-automations";
import { SidebarCustomize } from "../../app/shell/sidebar/views/sidebar-customize";
import { SidebarPortals } from "../../app/shell/sidebar/views/sidebar-portals";
import { GalleryState } from "../gallery-state";

const MINUTE = 60_000;
const NOW = Date.now();
const nothing = () => undefined;
const stop = () => nothing;
const allowed = { allowed: true } as const;

type Owner = CatalogGroupsHost["owner"];
type State = {
  label: string;
  view: Type<unknown>;
  inputs?: Record<string, unknown>;
  /** Answers of the Gateway by method. Without one the request never ends. */
  answers?: Record<string, unknown>;
  scopes?: readonly string[];
  owner?: object;
  data?: object;
  sections?: readonly RenderableSessionSection[];
  pinnedAgents?: readonly string[];
  deleting?: string;
  portals?: Partial<PortalsModel>;
  readResults?: boolean;
  height?: number;
};

const AGENTS = {
  defaultId: "main",
  mainKey: "main",
  scope: "per-sender",
  agents: ["main", "scout", "forge", "atlas"].map((id) => ({ id, name: id })),
};

function pictureOfContext(state: State): ApplicationContext {
  const { answers = {} } = state;
  const { context } = createCardsContext({
    scopes: state.scopes,
    methods: [
      "agents.delete",
      "chat.send",
      "cron.list",
      "plugins.list",
      "portal.list",
      "sessions.catalog.import",
      "templates.drafts.create",
    ],
    request: (method) => {
      const answer = answers[method];
      if (answer instanceof Error) {
        throw answer;
      }
      return answer ?? new Promise<never>(() => undefined);
    },
  });
  // SAFETY: a picture. It has what the views read.
  return Object.assign(context, {
    agents: {
      state: { agentsList: AGENTS },
      subscribe: stop,
      isDeleting: (id: string) => id === state.deleting,
    },
    agentSelection: { state: { selectedId: "main", scopeId: "main" }, subscribe: stop },
    config: { current: { openclawIdEnabled: false }, subscribe: stop },
    navigation: { snapshot: { pinnedAgentIds: state.pinnedAgents ?? [] }, subscribe: stop },
    runtimeConfig: { state: { configForm: {}, lastError: null }, subscribe: stop },
    router: { getState: () => ({ location: { pathname: "/plugins" } }), subscribe: stop },
    sessions: { archiveVisibility: nothing, state: { result: null } },
    sidebarAttention: {
      subscribe: stop,
      hasFailedAutomation: false,
      isAutomationResultRead: () => state.readResults === true,
      markAutomationResultRead: nothing,
    },
  }) as unknown as ApplicationContext;
}

/** What AppSidebar hands to a view, without a Gateway. Pressing does nothing. */
function pictureOfHost(state: State, context: ApplicationContext) {
  const element = document.createElement("div");
  const people = new SidebarPeoplePreferences(nothing);
  const zone = {
    entries: [],
    sidebarEntries: [],
    sessionRows: new Map<string, SidebarRecentSession>(),
    pluginTabs: new Map(),
  };
  const routeSelection = { rows: new Map() };
  const owner = {
    activeRouteId: "chat",
    basePath: "",
    clearSessionSelection: nothing,
    collapsedSessionSections: new Set<string>(),
    connected: true,
    contextualSidebar: undefined,
    dismissTransientMenus: nothing,
    effectiveSessionSortMode: () => "updated",
    effectiveSessionsGrouping: () => "none",
    enabledRouteIds: undefined,
    expandedAgentId: () => "main",
    gatewayTimeForSavedPin: nothing,
    getRouteSessionKey: () => "agent:main:main",
    handleSessionRowClick: (event: MouseEvent) => event.preventDefault(),
    hostElement: element,
    isSessionChildrenExpanded: () => false,
    isSessionChildrenFullyShown: () => false,
    mainSessionRow: () => null,
    narration: null,
    navigationView: "sessions",
    navigationVisible: true,
    openMainSession: nothing,
    people,
    peopleView: undefined,
    presencePeople: new Map<string, HTMLElement>(),
    prepareSessionNavigation: nothing,
    readNewSessionAccess: () => allowed,
    readSessionMutationAccess: () => allowed,
    requestOpenNewSession: nothing,
    routeOpensDraft: () => false,
    selectedAgentMainSessionKey: (id: string) => `agent:${id}:main`,
    selectedSessionKeys: new Set<string>(),
    sessionDataContext: context,
    sessionOwnerFilterActive: false,
    sessionOwnershipVisibility: { filters: false, avatars: false },
    sessionProjection: { heldSubtitle: nothing, resolveSubtitle: () => ({}) },
    sessionsShowPreview: true,
    sessionsStatusFilter: "active",
    sidebarAgentsMode: "roster",
    sidebarEntries: [],
    sidebarLiveActivity: true,
    sidebarMenus: { openSessionMenu: nothing, closeSessionMenu: nothing, sessionMenu: null },
    sidebarRouteSelection: () => routeSelection,
    sidebarSessionHref: ({ key }: SidebarRecentSession) => `#${key}`,
    sidebarSnapshot: null,
    sidebarZone: () => zone,
    terminalAvailable: true,
    toggleSection: nothing,
    visibleHomeSession: nothing,
    ...state.owner,
    sessionData: {
      childSessionErrorsByParent: new Map<string, string>(),
      context,
      loadMoreSessionCatalog: nothing,
      loadingMoreSessionCatalogIds: new Set<string>(),
      ownerCounts: { counts: null, error: null, refresh: nothing },
      presenceInstanceId: undefined,
      presencePayload: undefined,
      refreshSidebarSessions: () => Promise.resolve(),
      rosterLoadFailed: false,
      rosterSnapshot: null,
      sessionListError: null,
      sessionsLoading: false,
      ...state.data,
    },
    sessionOrganizer: {
      draggingSessionKey: null,
      draggingSidebarSection: null,
      finishSidebarEntryDrag: nothing,
      isDraggingChildSession: false,
      isPersonalSessionPin: () => false,
      parentDropTarget: null,
      sectionDrag: nothing,
      sectionDragLeave: nothing,
      sectionHeaders: new Map<string, HTMLElement>(),
      sessionDropTarget: null,
      sessionListRemovalDrop: false,
      sidebarSectionDropTarget: null,
      sidebarZoneDropTarget: null,
      startSidebarEntryDrag: nothing,
      dragOverSession: nothing,
      leaveSession: nothing,
    },
  } as unknown as Owner;
  const sections = [...(state.sections ?? [])];
  return {
    owner,
    list: signal({
      rows: sections.flatMap(({ rows }) => rows),
      sections,
      listButton: false,
      loading: false,
      startingUp: false,
      empty: false,
      error: null,
      filterPending: false,
    }),
    people: { directory: signal(undefined) },
    zone: signal(zone),
    catalogs: signal([]),
    routeSelection: signal(routeSelection),
    rowRoute: () => computed(nothing),
    select: <T>(read: (owner: Owner) => T) => computed(() => read(owner)),
    scroll: new SidebarScroll({
      isConnected: true,
      navigationView: "sessions",
      contextualSidebar: undefined,
      sidebarSnapshot: null,
      snapshot: { capture: nothing },
    }),
    pullRequests: { count: () => 0, summary: nothing },
    groupMenu: { group: signal(null), openSessionGroupMenu: nothing },
    catalogMenu: new CatalogMenuState(),
    menus: {
      catalogViewMenuPosition: null,
      openCatalogViewMenu: nothing,
      toggleCatalogViewMenu: nothing,
    },
  };
}

/** A view in a sidebar as wide as that of the shell. */
@Component({
  selector: "gallery-list-sidebar",
  imports: [NgComponentOutlet, SidebarCatalogMenu],
  template: `
    <aside class="sidebar gallery-list">
      <div class="sidebar-shell">
        <div #scroller class="sidebar-shell__body" [style.max-height.px]="state().height">
          <div #content class="sidebar-session-content">
            <ng-container
              [ngComponentOutlet]="state().view"
              [ngComponentOutletInputs]="picture().inputs"
              [ngComponentOutletInjector]="picture().injector"
            />
          </div>
        </div>
      </div>
    </aside>
    <openclaw-catalog-session-menu
      [host]="picture().host.owner"
      [menu]="picture().host.catalogMenu"
    />
  `,
  styleUrl: "../../app/shell/sidebar/frame/styles/app-sidebar.css",
  styles: `
    .gallery-list.sidebar {
      position: relative;
      display: block;
      width: 280px;
      max-width: 100%;
      height: auto;
      border: 1px solid var(--border);
    }

    .gallery-lists {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: flex-start;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryListSidebar {
  readonly state = input.required<State>();

  private readonly parent = inject(Injector);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>("scroller");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");

  protected readonly picture = computed(() => untracked(() => this.draw(this.state())));

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender({
      earlyRead: () => {
        const { scroll } = this.picture().host;
        destroyRef.onDestroy(scroll.connectScroller(this.scroller().nativeElement));
        destroyRef.onDestroy(scroll.connectContent(this.content().nativeElement));
      },
    });
  }

  private draw(state: State) {
    const context = pictureOfContext(state);
    const host = pictureOfHost(state, context);
    const portals = new PortalsSidebarSource();
    if (state.portals) {
      // SAFETY: the sidebar reads only what the pictures give.
      portals.register(state.portals as PortalsModel);
    }
    return {
      host,
      inputs: { ...(state.view === AutomationsFilter ? {} : { host }), ...state.inputs },
      injector: Injector.create({
        parent: this.parent,
        providers: [
          { provide: APPLICATION_CONTEXT, useValue: context },
          { provide: PortalsSidebarSource, useValue: portals },
          { provide: SIDEBAR_HOST, useValue: host },
        ],
      }),
    };
  }
}

const job = (id: string, name: string, extra: object = {}) => ({
  id,
  name,
  enabled: true,
  updatedAtMs: 0,
  lastRunStatus: "ok",
  schedule: { kind: "cron", expr: "0 9 * * *" },
  scheduleKind: "cron",
  nextRunAtMs: NOW + 3 * 24 * 60 * MINUTE,
  ...extra,
});
const JOBS = [
  job("broken", "Nightly backup", { lastRunStatus: "error" }),
  job("missed", "Morning report", {
    lastDeliveryStatus: "not-delivered",
    lastDeliveryError: "Destination unavailable",
  }),
  job("result", "Flight prices", {
    lastMeaningfulResult: { outcome: "progress", summary: "Round trip down to $612", atMs: 5 },
  }),
  job("running", "Sort the inbox", { runningAtMs: NOW }),
  job("long", "Summarize every pull request that changed since the last release"),
  job("paused", "Weekly digest", { enabled: false }),
  job("ended", "Release check", {
    enabled: false,
    oneShotEnded: true,
    lastRunStatus: "error",
    lastRunAtMs: NOW - 2 * 24 * 60 * MINUTE,
  }),
];
const inventory = (jobs: readonly object[]) => ({
  jobs,
  total: jobs.length,
  offset: 0,
  limit: 200,
  hasMore: false,
  nextOffset: null,
  snapshotRevision: "1",
});

const person = (id: string, name: string, idle = 0): PresenceEntry => ({
  instanceId: `tab-${id}`,
  ts: NOW,
  lastActivityAt: NOW - idle * MINUTE,
  user: { id, identity: { type: "profile", id }, name },
});
const PRESENCE = {
  presence: [
    person("ada", "Ada Lovelace"),
    person("grace", "Grace Hopper", 10),
    person("long", "A person whose name is longer than the sidebar is wide"),
    { instanceId: "raw", ts: NOW, user: { id: "raw", name: "Without a profile" } },
  ],
};
const COUNTS = new Map([
  ["ada", { open: 7, running: 1 }],
  ["grace", { open: 128, running: 0 }],
  ["long", { open: 12, running: 12 }],
]);

const portal = (id: string, title: string, port: number, permanent = false) => ({
  id,
  title,
  port,
  ...(permanent ? { permanent: { name: title.toLowerCase() } } : {}),
});
const PORTALS = {
  selectedPortalId: () => "p3000",
  portals: () => [
    portal("p3000", "Preview of the new start page with its animations", 3000),
    portal("p8080", "Notes", 8080, true),
  ],
  closedPermanent: () => [{ name: "wiki", title: "Wiki", port: 9090 }],
  presentation: () => ({ routePortalId: "p3000" }),
} as unknown as Partial<PortalsModel>;

const plugin = (id: string, name: string, origin: string, installedAt?: number) => ({
  id,
  name,
  installed: true,
  enabled: true,
  origin,
  installedAt,
});
const PLUGINS = {
  plugins: [
    plugin("github", "GitHub", "global", 3),
    plugin("weather", "Weather and tides for sailors and surfers", "global", 2),
    plugin("browser", "Browser", "bundled"),
  ],
};

const page = (rows: CatalogRowView[], fields: Partial<CatalogPageView> = {}): CatalogPageView => ({
  sectionId: "page",
  rows,
  total: rows.length,
  toggle: null,
  ...fields,
});
const threadRow = (label: string, fields: Partial<CatalogRowView> = {}): CatalogRowView => {
  const catalogKey = { catalogId: "codex", hostId: "gateway:local", threadId: label };
  return {
    key: label,
    identityKey: label,
    catalogKey,
    label,
    meta: "3h",
    color: null,
    active: false,
    running: false,
    href: `#${label}`,
    canOpenTerminal: true,
    pullRequest: undefined,
    session: undefined,
    menu: {
      key: catalogKey,
      agentId: "main",
      routeId: "chat",
      navigation: {},
      canOpenTerminal: false,
      canDelete: true,
      name: label,
      meta: "3h",
    },
    ...fields,
  };
};
const host = (fields: Partial<CatalogHostView> = {}): CatalogHostView => ({
  hostId: "gateway:local",
  label: "Local Codex",
  heading: false,
  error: undefined,
  total: 0,
  groups: [],
  ungrouped: page([]),
  ...fields,
});
const catalog = (fields: Partial<CatalogView> = {}): CatalogView => ({
  id: "codex",
  sectionId: "catalog:codex",
  label: "Codex",
  collapsed: false,
  running: false,
  unread: false,
  error: undefined,
  loadingMore: false,
  loadMoreLabel: null,
  newSession: allowed as unknown as CatalogView["newSession"],
  draggable: true,
  hosts: [],
  ...fields,
});
const catalogState = (label: string, view: CatalogView): State => ({
  label,
  view: SessionCatalogGroups,
  inputs: { catalog: view },
});
const PROJECT = {
  key: "project:/work/openclaw",
  kind: "project" as const,
  label: "openclaw",
  title: "/work/openclaw",
  collapsed: false,
  toggleId: "a",
  running: false,
  total: 2,
  page: page([threadRow("Fix the build"), threadRow("Write the changelog", { running: true })]),
};

const card = (id: string, name: string, extra: object = {}) => ({
  id,
  name,
  mainKey: `agent:${id}:main`,
  activeNow: false,
  ...extra,
});
const CARDS = [
  card("main", "Harbor", { textAvatar: "⚓", assistantPreview: "The build is green again." }),
  card("scout", "Scout", { activeNow: true, assistantPreview: "Reading the release notes" }),
  card("forge", "Forge", {
    assistantPreview: "A reply that is longer than the sidebar is wide and so ends early",
  }),
  card("atlas", "An agent with a name that does not fit into the sidebar"),
];
const roster = (cards: readonly object[], extra: object = {}) => ({
  rosterSnapshot: { cards, loading: false, error: null, subscriptionError: null, ...extra },
});
const session = (label: string, fields: Partial<SidebarRecentSession> = {}) =>
  sidebarSession({
    key: `agent:scout:${label.toLowerCase().replaceAll(" ", "-")}`,
    label,
    sessionId: label,
    ...fields,
  });
const SCOUT: RenderableSessionSection = {
  id: "agent:scout:recent",
  rows: [
    session("Compare the two plans", { hasActiveRun: true, status: "running" }),
    session("Answer the maintainers", { unread: true }),
  ],
  totalRowCount: 2,
  visibleRowCount: 2,
  visibleLimit: 5,
  collapsedVisibleRowCount: 2,
  renderHeader: false,
};

const STATES: readonly State[] = [
  {
    label: "Automations by what they need",
    view: SidebarAutomations,
    answers: { "cron.list": inventory(JOBS) },
    owner: { activeRouteId: "cron" },
  },
  {
    label: "No automations, read only",
    view: SidebarAutomations,
    answers: { "cron.list": inventory([]) },
    scopes: ["operator.read"],
  },
  { label: "Automations load", view: SidebarAutomations },
  {
    label: "Automations could not load",
    view: SidebarAutomations,
    answers: { "cron.list": new Error("The Gateway did not answer in time.") },
  },
  { label: "Filter of the automations", view: AutomationsFilter },
  {
    label: "People who are here",
    view: AppSidebarOnline,
    data: {
      presencePayload: PRESENCE,
      ownerCounts: { counts: COUNTS, error: null, refresh: nothing },
    },
  },
  {
    label: "Their sessions could not be counted",
    view: AppSidebarOnline,
    data: {
      presencePayload: PRESENCE,
      ownerCounts: { counts: null, error: "Failed", refresh: nothing },
    },
  },
  {
    label: "Nobody is here",
    view: AppSidebarOnline,
    data: {
      presencePayload: { presence: [] },
      ownerCounts: { counts: COUNTS, error: null, refresh: nothing },
    },
  },
  { label: "Portals", view: SidebarPortals, portals: PORTALS },
  {
    label: "Pin of a portal",
    view: PortalPinLink,
    inputs: { portalKey: "notes" },
    answers: { "portal.list": { portals: [portal("p8080", "Notes", 8080, true)] } },
  },
  {
    label: "Plugins and the pages for them",
    view: SidebarCustomize,
    answers: { "plugins.list": PLUGINS },
    owner: { activeRouteId: "plugins" },
  },
  {
    label: "Agents, two pinned, one with other sessions",
    view: SidebarAgentRoster,
    data: roster(CARDS),
    sections: [SCOUT],
    pinnedAgents: ["main", "atlas"],
  },
  {
    label: "The open agent, and one that is deleted",
    view: SidebarAgentRoster,
    data: roster(CARDS),
    deleting: "forge",
  },
  {
    label: "Agents load",
    view: SidebarAgentRoster,
    data: roster([], { loading: true }),
  },
  {
    label: "Agents could not load",
    view: SidebarAgentRoster,
    data: roster(CARDS.slice(0, 2), { error: "Failed" }),
  },
  {
    label: "300 agents, a window of them drawn",
    view: SidebarAgentRoster,
    data: roster(Array.from({ length: 300 }, (_, i) => card(`a${i}`, `Agent ${i + 1}`))),
    height: 240,
  },
  catalogState(
    "Sessions of a coding CLI",
    catalog({
      loadMoreLabel: "Show more",
      hosts: [
        host({
          total: 5,
          groups: [
            PROJECT,
            { ...PROJECT, key: "b", label: "website", collapsed: true, running: true, page: null },
          ],
          ungrouped: page(
            [
              threadRow("Open now", { active: true }),
              threadRow("A colored one", { color: "cyan" }),
              threadRow("With a pull request", { pullRequest: { numbers: [42], state: "open" } }),
              threadRow("A session whose title is longer than the sidebar is wide"),
            ],
            { toggle: { expanded: false, label: "Show more" } },
          ),
        }),
        host({
          hostId: "node:laptop",
          label: "Laptop",
          heading: true,
          total: 1,
          ungrouped: page([threadRow("On the laptop")]),
        }),
      ],
    }),
  ),
  catalogState(
    "A computer that is offline, and the next page on its way",
    catalog({
      error: "Laptop: the computer is offline",
      loadMoreLabel: "Loading…",
      loadingMore: true,
      hosts: [
        host({ hostId: "node:laptop", label: "Laptop", heading: true, error: "It is offline" }),
      ],
    }),
  ),
  catalogState("Closed, and something runs", catalog({ collapsed: true, running: true })),
];

/** The other lists of the sidebar in every state. Clicks do nothing, but menus open. */
@Component({
  selector: "gallery-sidebar-lists",
  imports: [GalleryListSidebar, GalleryState],
  template: `
    <div class="gallery-lists">
      @for (state of states; track state.label) {
        <gallery-state [label]="state.label">
          <gallery-list-sidebar [state]="state" />
        </gallery-state>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class GallerySidebarLists {
  protected readonly states = STATES;
}
