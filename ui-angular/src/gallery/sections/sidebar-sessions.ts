import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type {
  SidebarRecentSession,
  SidebarSessionAttention,
} from "@ui/components/app-sidebar-session-types.ts";
import { APPLICATION_CONTEXT } from "../../app/core/runtime/application-context.token";
import { sidebarSession } from "../../app/shared/session-view/testing/sidebar-session";
import type { CatalogGroupsHost } from "../../app/shell/sidebar/catalogs/catalog-groups-host";
import { CatalogMenuState } from "../../app/shell/sidebar/catalogs/catalog-menu-state";
import { SidebarScroll } from "../../app/shell/sidebar/session-data/sidebar-scroll";
import type { SessionListView } from "../../app/shell/sidebar/session-data/sidebar-sessions";
import {
  SectionFilter,
  type SectionFilterOptions,
} from "../../app/shell/sidebar/sessions/section-filter";
import { SessionList } from "../../app/shell/sidebar/sessions/session-list";
import type { RenderableSessionSection } from "../../app/shell/sidebar/sessions/session-list-host";
import { SidebarOwnerPicker } from "../../app/shell/sidebar/sessions/sidebar-owner-picker";
import { GalleryState } from "../gallery-state";

const MINUTE = 60_000;
const nothing = () => undefined;
const denied = {
  allowed: false,
  requiredScope: "operator.write",
  reason: "Your role may only read sessions.",
  cause: "missing-scope",
} as const;
const allowed = { allowed: true, requiredScope: "operator.write" } as const;

type Owner = CatalogGroupsHost["owner"];
type Picture = {
  sections?: readonly RenderableSessionSection[];
  list?: Partial<SessionListView>;
  pins?: readonly SidebarRecentSession[];
  owner?: Partial<Owner>;
  organizer?: Partial<Owner["sessionOrganizer"]>;
  data?: Partial<Owner["sessionData"]>;
  /** Key of the open session. */
  open?: string;
};

const human = (name: string) => {
  const id = `profile-${name.toLowerCase().split(" ")[0]}`;
  return { type: "human", id, identity: { type: "profile", id }, label: name } as const;
};
const ask = (kind: "question" | "approval", preview: string): SidebarSessionAttention => ({
  kind,
  requests: [{ kind, id: preview, preview, count: 1, createdAtMs: 0 }],
});
const question = ask("question", "Which region?");
const approval = ask("approval", "Run the migration?");

const session = (label: string, fields: Partial<SidebarRecentSession> = {}) =>
  sidebarSession({
    key: `agent:main:${label.toLowerCase().replaceAll(/[^a-z]+/gu, "-")}`,
    label,
    sessionId: label,
    ...fields,
  });

function section(
  id: RenderableSessionSection["id"],
  rows: readonly SidebarRecentSession[],
  fields: Partial<RenderableSessionSection> = {},
): RenderableSessionSection {
  return {
    id,
    rows: [...rows],
    totalRowCount: rows.length,
    visibleRowCount: rows.length,
    visibleLimit: rows.length,
    collapsedVisibleRowCount: rows.length,
    renderHeader: true,
    ...fields,
  };
}

/** The members of the application that the rows read. */
function pictureOfContext(): ApplicationContext {
  const gateway = {
    snapshot: {
      phase: "connected",
      client: null,
      hello: { auth: { role: "operator", scopes: ["operator.admin"] }, features: {} },
      selfUser: null,
    },
    connection: { gatewayUrl: "", token: "", password: "" },
    subscribe: () => nothing,
    subscribeEvents: () => nothing,
  };
  // SAFETY: the list reads only these members.
  return {
    basePath: "",
    gateway,
    agents: { state: { agentsList: null }, subscribe: () => nothing },
    sessions: { archiveVisibility: nothing },
  } as unknown as ApplicationContext;
}

/** What `createSidebarSessions` gives, without a gateway. Pressing does nothing. */
function pictureOfHost(picture: Picture): CatalogGroupsHost {
  const context = pictureOfContext();
  const pins = picture.pins ?? [];
  const flags = { active: true, highlighted: true } as const;
  const sessionData = {
    childSessionErrorsByParent: new Map<string, string>(),
    context,
    dismissSessionListError: nothing,
    loadingMoreSessionCatalogIds: new Set<string>(),
    presenceInstanceId: undefined,
    presencePayload: undefined,
    retryChildSessions: nothing,
    sessionListError: null,
    sessionsLoading: false,
    sessionsResult: null,
    sessionsStartingUp: false,
    wakeSidebarSessions: nothing,
    ...picture.data,
  };
  const sessionOrganizer = {
    draggingSessionKey: null,
    draggingSidebarSection: null,
    isDraggingChildSession: false,
    isPersonalSessionPin: (key: string) => pins.some((pin) => pin.key === key),
    parentDropTarget: null,
    sectionHeaders: new Map<string, HTMLElement>(),
    sessionDropTarget: null,
    sessionListRemovalDrop: false,
    sidebarSectionDropTarget: null,
    sidebarZoneDropTarget: null,
    sectionDrag: nothing,
    sectionDragLeave: nothing,
    dragOverSession: nothing,
    leaveSession: nothing,
    handleSessionListDragOver: nothing,
    handleSessionListDragLeave: nothing,
    handleSessionListDrop: nothing,
    ...picture.organizer,
  };
  const zone = {
    entries: pins.map(({ key }) => ({ type: "session" as const, key })),
    sidebarEntries: [],
    sessionRows: new Map(pins.map((pin) => [pin.key, pin])),
    pluginTabs: new Map(),
  };
  const routeSelection = {
    activeKey: picture.open ?? "",
    highlightedKey: picture.open ?? "",
    rows: new Map(picture.open ? [[picture.open, flags]] : []),
  };
  // SAFETY: a picture. It has what the list reads while it is drawn.
  const owner = {
    basePath: "",
    collapsedSessionSections: new Set<string>(),
    connected: true,
    clearSessionSelection: nothing,
    effectiveSessionSortMode: () => "updated",
    effectiveSessionsGrouping: () => "none",
    expandedAgentId: () => "main",
    gatewayTimeForSavedPin: nothing,
    handleSessionRowClick: (event: MouseEvent) => event.preventDefault(),
    isSessionChildrenExpanded: ({ children }: SidebarRecentSession) => children.length > 0,
    isSessionChildrenFullyShown: () => false,
    loadMoreSidebarSessions: () => Promise.resolve(),
    mainSessionRow: () => null,
    narration: null,
    presencePeople: new Map<string, HTMLElement>(),
    readNewSessionAccess: () => allowed,
    readSessionMutationAccess: () => allowed,
    routeOpensDraft: () => false,
    selectedSessionKeys: new Set<string>(),
    sessionDataContext: context,
    sessionInvolvingMeFilterActive: false,
    sessionOwnerFilterActive: false,
    sessionOwnerFilterId: null,
    sessionOwnerFilterPending: false,
    sessionOwnerOptions: [],
    sessionOwnerSelfId: null,
    sessionOwnershipVisibility: { filters: false, avatars: false },
    sessionProjection: { heldSubtitle: nothing, resolveSubtitle: () => ({}) },
    sessionsGrouping: "category",
    sessionsNestProjectGroups: false,
    sessionsShowPreview: true,
    sessionsStatusFilter: "active",
    setSessionOwnerFilter: nothing,
    showMoreChildren: nothing,
    sidebarAgentsMode: "chip",
    sidebarLiveActivity: true,
    sidebarMenus: { openSessionMenu: nothing, closeSessionMenu: nothing, sessionMenu: null },
    sidebarRouteSelection: () => routeSelection,
    sidebarSessionHref: ({ key }: SidebarRecentSession) => `#${key}`,
    sidebarSnapshot: null,
    sidebarZone: () => zone,
    toggleSection: nothing,
    toggleSessionChildren: nothing,
    toggleSessionMenu: nothing,
    ...picture.owner,
    sessionData,
    sessionOrganizer,
  } as unknown as Owner;
  const sections = [...(picture.sections ?? [])];
  const list = signal<SessionListView>({
    rows: sections.flatMap(({ rows }) => rows),
    sections,
    listButton: false,
    loading: false,
    startingUp: false,
    empty: sections.length === 0,
    error: null,
    filterPending: false,
    ...picture.list,
  });
  return {
    owner,
    list,
    zone: signal(zone).asReadonly() as CatalogGroupsHost["zone"],
    catalogs: signal([]),
    routeSelection: signal(routeSelection),
    rowRoute: (key) => computed(() => (key() === picture.open ? flags : undefined)),
    select: (read, equal) => computed(() => read(owner), { equal }),
    scroll: new SidebarScroll({
      isConnected: true,
      navigationView: "sessions",
      contextualSidebar: undefined,
      sidebarSnapshot: null,
      snapshot: { capture: nothing },
    }),
    pullRequests: { count: nothing, summary: (_key, _worktree, initial) => initial },
    groupMenu: { group: signal(null), openSessionGroupMenu: nothing },
    catalogMenu: new CatalogMenuState(),
    menus: {
      catalogViewMenuPosition: null,
      openCatalogViewMenu: nothing,
      toggleCatalogViewMenu: nothing,
    },
  };
}

/** The list in a sidebar as wide as that of the shell, with a scroller of its own. */
@Component({
  selector: "gallery-session-sidebar",
  imports: [SessionList],
  template: `
    <aside class="sidebar gallery-sidebar">
      <div class="sidebar-shell">
        <div #scroller class="sidebar-shell__body" [style.max-height.px]="height()">
          <div #content class="sidebar-session-content">
            <app-session-list [host]="host" />
          </div>
        </div>
      </div>
    </aside>
  `,
  styleUrl: "../../app/shell/sidebar/frame/styles/app-sidebar.css",
  styles: `
    .gallery-sidebar.sidebar {
      position: relative;
      display: block;
      width: 280px;
      max-width: 100%;
      height: auto;
      border: 1px solid var(--border);
    }

    .gallery-columns {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-4);
      align-items: flex-start;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GallerySessionSidebar {
  readonly picture = input.required<Picture>();
  readonly height = input<number>();

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>("scroller");
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private built: CatalogGroupsHost | undefined;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender({
      earlyRead: () => {
        const { scroll } = this.host;
        destroyRef.onDestroy(scroll.connectScroller(this.scroller().nativeElement));
        destroyRef.onDestroy(scroll.connectContent(this.content().nativeElement));
      },
    });
  }

  protected get host(): CatalogGroupsHost {
    return (this.built ??= pictureOfHost(this.picture()));
  }
}

const STATES = section("ungrouped", [
  session("Plan the release"),
  session("Open in the main pane", { lastMessagePreview: "The build is green again." }),
  session("Compare the two migration plans", {
    hasActiveRun: true,
    status: "running",
    lastMessagePreview: "Reading the schema of the old table",
  }),
  session("Unread answer", { unread: true, lastMessagePreview: "Here is the summary you wanted" }),
  session("Which region should I use?", { attention: question }),
  session("Wants to run a command", { attention: approval, hasActiveRun: true }),
  session("Failed run", {
    status: "failed",
    unread: true,
    attention: { kind: "error", reason: "The model did not answer", sourceSessionKey: "a" },
  }),
  session("Blue session with an icon", { color: "blue", icon: "book" }),
  session("Session with an emoji", { icon: "🦞", unread: true }),
  session("A title that is longer than the sidebar is wide and so ends in a fade", {
    hasAutomation: true,
    workspaceKind: "worktree",
    pullRequest: { numbers: [128], state: "open" },
    lastMessagePreview: "A preview that is longer than the sidebar is wide as well",
  }),
  session("Draft of mine", { visibility: "draft", draftOwnedBySelf: true }),
  session("Unsent text", { hasComposerDraft: true, outboxAttentionCount: 2 }),
  session("The name is on its way", { titlePending: true }),
  session("Locked for me", { pinnable: false }),
]);

const child = (label: string, fields: Partial<SidebarRecentSession> = {}) =>
  session(label, { isChild: true, ...fields });
const PARENT = session("Write the migration guide", {
  childSessionKeys: ["a", "b", "c", "d", "e", "f"],
  childLoadParentKeys: ["agent:main:write-the-migration-guide"],
  children: [
    child("Collect the breaking changes", { hasActiveRun: true, status: "running" }),
    child("Check the examples", { unread: true }),
    child("Ask the maintainers", { attention: question }),
    child("Translate the headings"),
    child("Fifth"),
    child("Sixth"),
  ],
});
const LOADING = session("Loads its child sessions", {
  childSessionKeys: ["a"],
  childLoadParentKeys: ["agent:main:loads-its-child-sessions"],
  loadingChildren: true,
});

const GROUPS = [
  section("category:Work", [session("Budget"), session("Hiring plan")], { category: "Work" }),
  section("category:Home", [session("Garden", { unread: true })], { category: "Home" }),
  section("category:Empty", [], { category: "Empty" }),
  section("ungrouped", [
    session("Notes", { hasActiveRun: true, status: "running" }),
    session("Ideas"),
  ]),
];

const PEOPLE = [
  section("person:profile-ada", [session("Compiler notes", { owner: { actor: human("Ada") } })], {
    personOwner: human("Ada Lovelace"),
  }),
  section("person:profile-grace", [session("Ship log", { owner: { actor: human("Grace") } })], {
    personOwner: human("Grace Hopper"),
  }),
];

const LISTS: readonly { label: string; picture: Picture }[] = [
  {
    label: "States of a session",
    picture: { sections: [STATES], open: "agent:main:open-in-the-main-pane" },
  },
  {
    label: "Pinned and groups; one closed with a mark, one empty",
    picture: {
      pins: [session("Daily report", { pinned: true }), session("Inbox", { pinned: true })],
      sections: GROUPS,
      owner: { collapsedSessionSections: new Set(["ungrouped", "category:Home"]) },
    },
  },
  {
    label: "Child sessions, some loading, some failed",
    picture: {
      sections: [section("ungrouped", [PARENT, LOADING])],
      owner: { isSessionChildrenExpanded: () => true },
      data: {
        childSessionErrorsByParent: new Map([
          ["agent:main:loads-its-child-sessions", "The Gateway did not answer in time."],
        ]),
      },
    },
  },
  {
    label: "Several selected",
    picture: {
      sections: [
        section("ungrouped", [session("First"), session("Second"), session("Third")], {
          renderHeader: false,
        }),
      ],
      owner: { selectedSessionKeys: new Set(["agent:main:first", "agent:main:second"]) },
    },
  },
  {
    label: "A session dragged to a group, a row and a section marked for a drop",
    picture: {
      sections: GROUPS,
      organizer: {
        draggingSessionKey: "agent:main:ideas",
        sessionDropTarget: "category:Work",
        parentDropTarget: "agent:main:garden",
        sidebarSectionDropTarget: { sectionId: "ungrouped", position: "before" },
      },
    },
  },
  {
    label: "A child session dragged out of its parent",
    picture: {
      sections: [section("ungrouped", [session("Parent")])],
      organizer: { isDraggingChildSession: true },
    },
  },
  {
    label: "By person",
    picture: {
      sections: PEOPLE,
      owner: {
        sessionsGrouping: "person",
        sessionOwnershipVisibility: { filters: true, avatars: true },
      },
    },
  },
  {
    label: "Owners shown",
    picture: {
      sections: [
        section("ungrouped", [
          session("Of Ada", { owner: { actor: human("Ada Lovelace") } }),
          session("Of Grace, running", {
            owner: { actor: human("Grace Hopper") },
            hasActiveRun: true,
          }),
        ]),
      ],
      owner: { sessionOwnershipVisibility: { filters: true, avatars: true } },
    },
  },
  {
    label: "Archived, and read only",
    picture: {
      sections: [
        section("ungrouped", [
          session("Old plan", { archived: true }),
          session("Older plan", { archived: true, lastMessagePreview: "Done." }),
        ]),
      ],
      owner: {
        sessionsStatusFilter: "archived",
        readSessionMutationAccess: () => denied,
        readNewSessionAccess: () => denied,
      },
    },
  },
  {
    label: "Snoozed",
    picture: {
      sections: [
        section("ungrouped", [
          session("Follow up", { snoozedUntil: Date.now() + 90 * MINUTE }),
          session("Next week", { snoozedUntil: Date.now() + 6 * 24 * 60 * MINUTE }),
        ]),
      ],
      owner: { sessionsStatusFilter: "snoozed" },
    },
  },
  {
    label: "More to show, more to load",
    picture: {
      sections: [
        section("category:Work", [session("One"), session("Two")], {
          category: "Work",
          totalRowCount: 30,
          collapsedVisibleRowCount: 1,
        }),
      ],
      list: { listButton: true, loading: false },
    },
  },
  {
    label: "Loads more",
    picture: {
      sections: [section("ungrouped", [session("One")], { renderHeader: false })],
      list: { listButton: true, loading: true },
    },
  },
  {
    label: "Could not load",
    picture: {
      sections: [section("ungrouped", [session("Still here")], { renderHeader: false })],
      data: { sessionListError: "The Gateway did not answer in time. Check the connection." },
    },
  },
  { label: "The agent starts", picture: { data: { sessionsStartingUp: true } } },
  {
    label: "Nothing archived",
    picture: { owner: { sessionsStatusFilter: "archived" } },
  },
];

const LONG: Picture = {
  sections: [
    section(
      "ungrouped",
      Array.from({ length: 400 }, (_, index) =>
        session(`Session ${index + 1}`, { key: `agent:main:long-${index + 1}` }),
      ),
    ),
  ],
  open: "agent:main:long-3",
};

const OWNERS: Picture = {
  owner: {
    sessionOwnershipVisibility: { filters: true, avatars: true },
    sessionOwnerOptions: [human("Ada Lovelace"), human("Grace Hopper")],
    sessionOwnerSelfId: "profile-ada",
    sessionOwnerFilterId: "profile-grace",
  },
};

/** The session list of the sidebar in every state. Clicks do nothing. */
@Component({
  selector: "gallery-sidebar-sessions",
  imports: [GallerySessionSidebar, GalleryState, SectionFilter, SidebarOwnerPicker],
  providers: [{ provide: APPLICATION_CONTEXT, useFactory: pictureOfContext }],
  template: `
    <div class="gallery-columns">
      @for (list of lists; track list.label) {
        <gallery-state [label]="list.label">
          <gallery-session-sidebar [picture]="list.picture" />
        </gallery-state>
      }
      <gallery-state label="400 sessions, a window of them drawn">
        <gallery-session-sidebar id="long" [picture]="long" [height]="260" />
      </gallery-state>
      <gallery-state label="Whose sessions">
        <aside class="sidebar gallery-sidebar">
          <div class="sidebar-panel-header"><app-sidebar-owner-picker [host]="owners" /></div>
        </aside>
      </gallery-state>
      <gallery-state label="Filter of a section, and one that hides something">
        <aside class="sidebar gallery-sidebar">
          <div class="sidebar-panel-header" id="filters">
            <app-section-filter [options]="unfiltered" />
            <app-section-filter [options]="filtered" />
          </div>
        </aside>
      </gallery-state>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class GallerySidebarSessions {
  protected readonly lists = LISTS;
  protected readonly long = LONG;
  protected readonly owners = pictureOfHost(OWNERS);
  protected readonly unfiltered = filterOptions(false);
  protected readonly filtered = filterOptions(true);
}

function filterOptions(filtered: boolean): SectionFilterOptions {
  const options = [
    { value: "all", label: "All" },
    { value: "running", label: "Running" },
  ];
  return {
    label: "Filter people",
    resetLabel: "Show everyone",
    pickers: () => [
      {
        id: `status-${filtered}`,
        label: "Status",
        value: filtered ? "running" : "all",
        options,
        onChange: nothing,
      },
    ],
    filtered: () => filtered,
    onReset: nothing,
  };
}
