import {
  afterNextRender,
  afterRenderEffect,
  computed,
  DestroyRef,
  effect,
  runInInjectionContext,
  signal,
  untracked,
  type Signal,
  type ValueEqualityFn,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { AppSidebarProps } from "@ui/components/app-sidebar-base.ts";
import type { SidebarNarration } from "@ui/components/app-sidebar-session-narration.ts";
import {
  sameSidebarRouteSelection,
  type SidebarRouteRowFlags,
} from "@ui/components/app-sidebar-route-selection.ts";
import { sameSidebarZone } from "@ui/components/app-sidebar-session-navigation-logic.ts";
import {
  loadStoredHiddenSessionCatalogIds,
  SIDEBAR_HIDDEN_SESSION_CATALOGS_CHANGED_EVENT,
} from "@ui/components/app-sidebar-session-types.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { createTimeout } from "../../../core/adapters/timers";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createSessionAttention } from "../../../shared/session-view/session-attention";
import { readCatalogViews } from "../catalogs/catalog-view-model";
import { mountCatalogRows } from "../catalogs/mounted-catalog-rows";
import { dismissSelectionOutside } from "./selection-dismissal";
import { createSessionPullRequestIndicators } from "./session-pull-request-indicators";
import { SidebarOwner, type SidebarOwnerOptions } from "./sidebar-owner";
import { createSidebarPageView } from "./sidebar-page-view";
import { createSidebarPeople } from "./sidebar-people";
import { bindSidebarProperties, type SidebarInputs } from "./sidebar-properties";
import { SidebarSessionsRegistry } from "./sidebar-sessions-registry";
import { equalSidebarContext, selectSidebarContext } from "./substitutes/sidebar-context-state";
import { createSessionOwnerFilterQuery } from "./substitutes/session-owner-filter";

export type SidebarSessionsOptions = AdapterOptions &
  SidebarOwnerOptions & {
    /** The element of the sidebar. Keyboard, pointer and presence state are read from it. */
    host: HTMLElement;
    /** What the shell passes in. Read reactively. */
    inputs: () => SidebarInputs;
    context?: ApplicationContext;
  };

export type SidebarSessions = ReturnType<typeof createSidebarSessions>;

/**
 * The session list of the sidebar as signals. Call it once, in the component of the sidebar. It
 * starts after the first render and stops with the injection context.
 *
 * `owner` holds the operations and every detail of the state, and mutates in place. A view reads
 * it through `select`, which follows its publications.
 */
export function createSidebarSessions(options: SidebarSessionsOptions) {
  const injector = adapterInjector(createSidebarSessions, options);
  const context = options.context ?? injector.get(APPLICATION_CONTEXT);
  const adapter = { injector };

  const published = signal(0);
  const prepared = signal(0);
  const notify = () => published.update((value) => value + 1);

  const router = sidebarRouter(context.router);
  const properties = bindSidebarProperties(options.host, () => ({ router, ...options.inputs() }));
  const visible = () => properties.read("navigationVisible");
  const owner = runInInjectionContext(
    injector,
    () => new SidebarOwner(context, properties.host, options),
  );
  /** Changes when the owner has prepared a publication. */
  const current = () => {
    prepared();
    return owner;
  };

  const attention = createSessionAttention({
    context,
    questions: owner.attentionQuestions,
    host: options.host,
    presented: visible,
    onSnoozeWake: () => owner.sessionData.sidebarContinuation?.synchronize(true),
    injector,
  });
  owner.attention = attention;
  const people = createSidebarPeople({
    context,
    owner,
    preferences: owner.people,
    track: () => {
      published();
      properties.read("navigationView");
    },
    injector,
  });
  owner.peopleView = people;
  const pageView = createSidebarPageView(context, owner);
  owner.pageView = pageView;
  const snapshot = subscribableSignal(
    () => owner.snapshot,
    (saved) => saved.read(),
    adapter,
  );

  const routed = signal(0);
  const contextual = computed(
    () => {
      routed();
      return selectSidebarContext(context.router.getState());
    },
    { equal: equalSidebarContext },
  );

  effect(() => {
    properties.track();
    published();
    snapshot();
    contextual();
    people.directory();
    untracked(() => {
      owner.scroll.capture();
      people.synchronizeActivity();
      owner.snapshot.synchronize();
      owner.prepareRender();
      owner.sessionData.synchronize();
      owner.pinnedSessions.synchronize();
      owner.routeFlags = Object.fromEntries(owner.sidebarRouteSelection().rows);
      prepared.update((value) => value + 1);
    });
  }, adapter);
  createSessionOwnerFilterQuery(owner.sessionOwnerFilter, current, adapter);
  const narration = createNarration(owner, { current, visible, adapter });

  /** A new value for each state a view may show. While hidden only navigation changes it. */
  const presentation = computed(() => {
    i18nRevision();
    properties.read("connected");
    properties.read("activeRouteId");
    properties.read("sessionKey");
    properties.read("navigationView");
    properties.read("sidebarAgentsMode");
    if (visible()) {
      prepared();
      attention.resolve();
      narration.revision();
    }
    return {};
  });
  const select = <T>(read: (owner: SidebarOwner) => T, equal?: ValueEqualityFn<T>): Signal<T> =>
    computed(
      () => {
        presentation();
        return untracked(() => read(owner));
      },
      { equal },
    );

  const pullRequests = createSessionPullRequestIndicators({
    connected: () => current().isConnected && properties.read("connected"),
    presented: () => visible() && !current().sidebarSnapshot,
    rows: () => {
      prepared();
      return untracked(() => owner.readSessionPullRequestRows());
    },
    selectedAgentId: () => {
      prepared();
      return untracked(() => owner.selectedAgentIdForSessions());
    },
    gateway: () => current().sessionDataContext.gateway,
    sessions: () => current().sessionDataContext.sessions,
    injector,
  });
  owner.sessionPullRequests = pullRequests;

  // The rail, the menus and the pinned section share one zone, which changes only with its content.
  const zone = select((source) => source.reconciledSidebarZone(), sameSidebarZone);
  owner.sidebarZone = zone;
  const routeSelection = select(
    (source) => source.sidebarRouteSelection(),
    sameSidebarRouteSelection,
  );
  const catalogs = select(readCatalogViews);
  mountCatalogRows(catalogs, (key) => owner.sessionProjection.mountCatalogRow(key), adapter);
  const catalogStatus = select((source) => ({
    ...source.sessionData.sessionCatalogRefreshStatus,
    rowsFailed: source.catalogLoadFailed,
  }));

  effect(() => {
    const { error, rowsFailed } = catalogStatus();
    if ((catalogs().length > 0 || error !== null) && !rowsFailed) {
      untracked(() => void owner.loadCatalogRuntime());
    }
  }, adapter);

  const subtitleRefresh = createTimeout(
    () => {
      const lines = untracked(narration.source);
      if (lines) {
        lines.refresh();
      } else {
        owner.invalidate();
      }
    },
    0,
    adapter,
  );
  let wasAlongside: boolean | undefined;
  afterRenderEffect(
    {
      mixedReadWrite: () => {
        prepared();
        narration.revision();
        const alongside = properties.read("sidebarAlongsidePage");
        untracked(() => {
          owner.sessionData.refreshPresentation();
          owner.commitRender();
          owner.narrationLoader.sync();
          owner.snapshot.capture();
          people.synchronizeRendered();
          owner.scroll.restore();
          if (alongside !== wasAlongside) {
            wasAlongside = alongside;
            pageView.synchronize();
          }
          const deadline = owner.sessionProjection.subtitleDeadline;
          if (owner.isConnected && owner.navigationVisible && Number.isFinite(deadline)) {
            subtitleRefresh.schedule(Math.max(0, deadline - Date.now()));
          } else {
            subtitleRefresh.cancel();
          }
        });
      },
    },
    adapter,
  );

  const registry = injector.get(SidebarSessionsRegistry);
  let stops: (() => void)[] | undefined;
  let destroyed = false;
  const start = () => {
    if (destroyed || stops) {
      return;
    }
    stops = [
      ...followSources(owner, context, options.host, notify),
      context.router.subscribe(() => routed.update((value) => value + 1)),
      context.gateway.subscribeEvents(owner.narrationLoader.handleEvent),
      pageView.connect(),
    ];
    routed.update((value) => value + 1);
    owner.attach();
    stops.push(attention.connect(), people.connect(), registry.register(owner));
  };
  afterNextRender({ mixedReadWrite: start }, adapter);
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    if (stops) {
      owner.dismissTransientMenus();
      owner.detach();
      stops.forEach((stop) => stop());
    }
  });

  return {
    owner,
    select,
    attention,
    people,
    /** Reads track signals, so call them in a computed or a template, not inside `select`. */
    pullRequests,
    scroll: owner.scroll,
    catalogMenu: owner.catalogMenu,

    /** Sidebar of the open page, which then replaces the session list. */
    contextual,
    /**
     * `pending`: the saved sidebar is still being read, so show nothing yet. `cached`: the rows
     * are those of the last visit.
     */
    snapshot: computed(
      () => {
        const state = snapshot();
        return {
          pending: state?.pending === true,
          saved: state?.saved === true,
          cached: Boolean(current().sidebarSnapshot),
        };
      },
      {
        equal: (a, b) => a.pending === b.pending && a.saved === b.saved && a.cached === b.cached,
      },
    ),
    list: select(readSessionList),
    zone,
    routeSelection,
    /** Which row is current. Only the rows that a navigation leaves and enters change. */
    rowRoute(sessionKey: () => string): Signal<SidebarRouteRowFlags | undefined> {
      return computed(() => routeSelection().rows.get(sessionKey()), {
        equal: (a, b) => a?.active === b?.active && a?.highlighted === b?.highlighted,
      });
    },
    catalogs,
    catalogStatus,
    /** Text of the running sessions, by session key. Null while nothing runs. */
    narration: narration.source,
  };
}

/** The application router in the shape of the property of ui/src, where matches name modules. */
function sidebarRouter(
  source: ApplicationContext["router"],
): NonNullable<AppSidebarProps["router"]> {
  type Matches = ReturnType<typeof source.getState>["matches"];
  const plain = (matches: Matches) => matches.map(({ module: _module, ...match }) => match);
  const convert = (state: ReturnType<typeof source.getState>) => ({
    ...state,
    matches: plain(state.matches),
    pendingMatches: plain(state.pendingMatches),
    cachedMatches: plain(state.cachedMatches),
  });
  return {
    getState: () => convert(source.getState()),
    subscribeSelector(selector, listener, equal = Object.is) {
      let selected = selector(convert(source.getState()));
      return source.subscribe((state) => {
        const next = selector(convert(state));
        if (!equal(selected, next)) {
          selected = next;
          listener(next);
        }
      });
    },
  };
}

/** What the list shows. `rows` are its top-level sessions; `sections` the pages of them on screen. */
function readSessionList(owner: SidebarOwner) {
  const { sessionData } = owner;
  const rows = owner.visibleRootRows();
  const { sections, needsListButton } = owner.zonedVisibleSections(rows);
  const more = Boolean(sessionData.sessionsResult?.hasMore);
  return {
    rows,
    sections,
    /** Offer another page below the list instead of in a section. */
    listButton: needsListButton === true,
    loading: sessionData.sessionsLoading,
    startingUp: sessionData.sessionsStartingUp,
    empty: rows.length === 0 && (owner.sessionsStatusFilter !== "active" || !more),
    error: sessionData.sessionListError,
    /** The filter needs to know who is signed in, and the Gateway has not said. */
    filterPending: owner.sessionOwnerFilterPending,
  };
}

export type SessionListView = ReturnType<typeof readSessionList>;

function followSources(
  owner: SidebarOwner,
  context: ApplicationContext,
  host: HTMLElement,
  notify: () => void,
): (() => void)[] {
  const refresh = () => {
    retireAcceptedCreate(owner, context);
    notify();
  };
  const requestUpdate = owner.sessionData.requestSessionDataUpdate;
  return [
    owner.subscribe(refresh),
    context.chatSubmissions.subscribeCreate(refresh),
    context.gateway.subscribe(refresh),
    context.theme.subscribe(notify),
    context.config.subscribe(notify),
    context.agentIdentity.subscribe(requestUpdate),
    context.plugins.subscribe(requestUpdate),
    dismissSelectionOutside(host, {
      selectedKeys: () => owner.selectedSessionKeys,
      clear: () => owner.clearSessionSelection(),
    }),
    listen(window, SIDEBAR_HIDDEN_SESSION_CATALOGS_CHANGED_EVENT, () => {
      owner.hiddenSessionCatalogIds = loadStoredHiddenSessionCatalogIds();
      owner.invalidate();
    }),
    listen(window, "openclaw:native-gateways-changed", () => {
      if (owner.isConnected) {
        owner.sidebarMenus.closeSessionMenu();
        notify();
      }
    }),
  ];
}

/** A session that was just created shows from its request until the list has it. */
function retireAcceptedCreate(owner: SidebarOwner, context: ApplicationContext): void {
  const created = context.chatSubmissions.readAcceptedCreate()?.creation.sessionKey;
  if (!created) {
    return;
  }
  const selected = context.gateway.snapshot.sessionKey;
  if (
    (selected && !areUiSessionKeysEquivalent(selected, created)) ||
    owner.sessionData.sessionsResult?.sessions.some((row) =>
      areUiSessionKeysEquivalent(row.key, created),
    )
  ) {
    context.chatSubmissions.retireAcceptedCreate();
  }
}

/** Follows the output of running sessions while one runs and the list shows previews. */
function createNarration(
  owner: SidebarOwner,
  {
    current,
    visible,
    adapter,
  }: { current: () => SidebarOwner; visible: () => boolean; adapter: AdapterOptions },
) {
  const source = signal<SidebarNarration | null>(null);
  const wanted = computed(() => {
    current();
    return untracked(() => {
      const { enabled, connected, rows } = owner.narrationSyncInput();
      return enabled && connected && rows.some((row) => row.hasActiveRun);
    });
  });
  const shown = computed(() => visible() && current().sessionsShowPreview);
  const revision = signal(0);

  effect((onCleanup) => {
    if (!wanted()) {
      source.set(null);
      return;
    }
    let active = true;
    onCleanup(() => {
      active = false;
    });
    void Promise.resolve(untracked(() => owner.narrationLoader.load())).then((loaded) => {
      if (active) {
        source.set(loaded);
      }
    });
  }, adapter);
  const lines = subscribableSignal(source, (loaded) => loaded.read(), adapter);
  effect(() => {
    if (shown()) {
      const activity = lines();
      untracked(() => {
        owner.sessionProjection.refreshSubtitles(activity);
        revision.update((value) => value + 1);
      });
    }
  }, adapter);

  return { source: source.asReadonly(), revision: revision.asReadonly() };
}
