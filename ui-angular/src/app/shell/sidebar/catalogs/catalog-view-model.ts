import type {
  SessionCatalogHost,
  SessionCatalogProfileRelation,
  SessionCatalogSession,
} from "@openclaw/gateway-protocol";
import { normalizeCatalogTimestamp } from "@openclaw/gateway-protocol/public-session-catalog";
import { normalizeSessionColorValue } from "@openclaw/gateway-protocol/session-agent-status";
import { isSessionRouteId } from "@ui/app-route-paths.ts";
import type { ApplicationNavigationOptions } from "@ui/app/context.ts";
import {
  CATALOG_SESSION_GROUP_LIMIT,
  catalogSessionGroups,
  formatSidebarTimestamp,
} from "@ui/components/app-sidebar-session-catalog-row.ts";
import {
  catalogErrorMessages,
  catalogSessionActivity,
  type CatalogSessionMenuRequest,
  type SidebarSessionCatalog,
} from "@ui/components/app-sidebar-session-catalogs.ts";
import type { AppSidebarSessionNavigationElement } from "@ui/components/app-sidebar-session-navigation.ts";
import {
  canWriteSidebarGroups,
  type SidebarRecentSession,
} from "@ui/components/app-sidebar-session-types.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { SessionMethodAccess } from "@ui/lib/session-method-access.ts";
import {
  buildCatalogSessionKey,
  catalogSessionKeyFromSearch,
  type CatalogSessionKey,
} from "@ui/lib/sessions/catalog-key.ts";
import type { CatalogProjectGrouping } from "@ui/lib/sessions/catalog-project-grouping.ts";
import { openCatalogSessionInTerminal } from "@ui/lib/sessions/catalog-terminal.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import type { CatalogSessionHost } from "./catalog-session-actions";

/**
 * What the catalog groups of the sidebar show: sessions that other tools keep, such as those of a
 * coding CLI. Replaces the derivations of ui/src/components/app-sidebar-session-catalog-render.tsx.
 */

export type CatalogViewHost = CatalogSessionHost &
  Pick<
    AppSidebarSessionNavigationElement,
    | "catalogOpenTarget"
    | "catalogSessionRows"
    | "collapsedSessionSections"
    | "expandedAgentId"
    | "readNewSessionAccess"
    | "readSessionMutationAccess"
  > & {
    readonly catalogProjectGrouping: CatalogProjectGrouping;
    /** The catalogs with something to show, after the filters of the sidebar. */
    listedSessionCatalogs(): readonly SidebarSessionCatalog[];
    configuredMainKey(): string;
    readonly sessionData: CatalogSessionHost["sessionData"] &
      Pick<
        AppSidebarSessionNavigationElement["sessionData"],
        "loadingMoreSessionCatalogIds" | "visibleSessionLimits"
      >;
  };

export type CatalogRowView = {
  /** Key of the OpenClaw session if one continues this one, otherwise its catalog key. */
  key: string;
  /** The same for every agent, and before and after a session continues it. */
  identityKey: string;
  catalogKey: CatalogSessionKey;
  label: string;
  meta: string;
  color: string | null;
  active: boolean;
  running: boolean;
  href: string;
  canOpenTerminal: boolean;
  pullRequest: SessionCatalogSession["pullRequest"];
  /** The session of the list that continues this one. The row then shows as a session row. */
  session: SidebarRecentSession | undefined;
  menu: CatalogSessionMenuRequest;
};

export type CatalogPageView = {
  sectionId: string;
  rows: CatalogRowView[];
  total: number;
  /** Null while everything fits on the first page. */
  toggle: { expanded: boolean; label: string } | null;
};

export type CatalogGroupView = {
  key: string;
  kind: SessionGroup["kind"];
  label: string;
  title: string;
  collapsed: boolean;
  /** Pass it to toggleSection. An old section id may be the collapsed one. */
  toggleId: string;
  running: boolean;
  total: number;
  /** Null while collapsed. */
  page: CatalogPageView | null;
};

export type CatalogHostView = {
  hostId: string;
  label: string;
  /** The Gateway's own sessions need no heading. */
  heading: boolean;
  error: string | undefined;
  total: number;
  groups: CatalogGroupView[];
  ungrouped: CatalogPageView;
};

export type CatalogView = {
  id: string;
  sectionId: string;
  label: string;
  collapsed: boolean;
  running: boolean;
  unread: boolean;
  error: string | undefined;
  loadingMore: boolean;
  /** Null when there is no further page and nothing to retry. */
  loadMoreLabel: string | null;
  /** Set when sessions can be started in this catalog. */
  newSession: SessionMethodAccess | null;
  /** Whether the section can be moved. */
  draggable: boolean;
  hosts: CatalogHostView[];
};

export function readCatalogViews(host: CatalogViewHost): CatalogView[] {
  const catalogs = host.listedSessionCatalogs();
  if (catalogs.length === 0) {
    return [];
  }
  const context: ReadContext = {
    host,
    agentId: host.expandedAgentId(),
    mainKey: host.configuredMainKey(),
    routeSessionKey: catalogRouteSessionKey(host),
    sessions: host.catalogSessionRows(),
    draggable: canWriteSidebarGroups(host),
  };
  return catalogs.map((catalog) => readCatalog(context, catalog));
}

type ReadContext = {
  host: CatalogViewHost;
  agentId: string;
  mainKey: string;
  routeSessionKey: string;
  sessions: ReadonlyMap<string, SidebarRecentSession>;
  draggable: boolean;
};

/** The session that the open page shows, in the key format of the rows. */
export function catalogRouteSessionKey(host: CatalogViewHost): string {
  if (host.activeRouteId === "terminal") {
    const { matches } = host.sessionDataContext.router.getState();
    const catalogKey = catalogSessionKeyFromSearch(matches[0]?.location.search ?? "");
    if (catalogKey) {
      return buildCatalogSessionKey(catalogKey, host.expandedAgentId());
    }
  }
  return isSessionRouteId(host.activeRouteId) ? host.getRouteSessionKey() : "";
}

/** A click on a row opens the terminal when the user prefers it and the session has one. */
export function openCatalogSession(host: CatalogViewHost, row: CatalogRowView): void {
  if (host.catalogOpenTarget === "terminal" && row.canOpenTerminal) {
    openCatalogSessionInTerminal(host, row.catalogKey, row.menu.agentId);
    return;
  }
  const { navigation, profileRelation, routeId } = row.menu;
  if (navigation.pathname) {
    host.prepareSessionNavigation(row.key, navigation.pathname, profileRelation);
  }
  host.onNavigate?.(routeId, navigation);
}

/** Shows all loaded sessions of a group, or its first page again. */
export function toggleCatalogPage(
  host: { setVisibleSessionLimit(sectionId: string, limit: number): void },
  page: CatalogPageView,
): void {
  host.setVisibleSessionLimit(
    page.sectionId,
    page.toggle?.expanded ? CATALOG_SESSION_GROUP_LIMIT : page.total,
  );
}

function readCatalog(context: ReadContext, catalog: SidebarSessionCatalog): CatalogView {
  const { host } = context;
  const sectionId = `catalog:${catalog.id}`;
  const collapsed = host.collapsedSessionSections.has(sectionId);
  const activity = catalogSessionActivity(
    catalog.visibleHosts.flatMap((source) => source.sessions),
    context.sessions,
  );
  const errors = catalogErrorMessages(catalog);
  const retry = catalog.requiresFreshList === true && errors.length > 0;
  const loadingMore =
    host.sessionData.loadingMoreSessionCatalogIds.has(catalog.id) ||
    (catalog.requiresFreshList === true &&
      Boolean(catalog.pending || catalog.hosts.some((source) => source.pending)));
  const more = retry || hasMoreSessions(host, catalog);
  return {
    id: catalog.id,
    sectionId,
    label: catalog.label,
    collapsed,
    running: activity.running,
    unread: activity.unread,
    error:
      errors.length > 0
        ? t("chat.sidebar.catalogDiscoveryHelp", { error: errors.join("; ") })
        : undefined,
    loadingMore,
    loadMoreLabel: !more
      ? null
      : loadingMore
        ? t("common.loading")
        : retry
          ? t("common.retry")
          : t("chat.selectors.loadMoreSessions"),
    newSession: catalog.capabilities.startTerminal === true ? host.readNewSessionAccess() : null,
    draggable: context.draggable,
    hosts: collapsed
      ? []
      : catalog.visibleHosts.map((source) => readHost(context, catalog, source)),
  };
}

function readHost(
  context: ReadContext,
  catalog: SidebarSessionCatalog,
  source: SessionCatalogHost,
): CatalogHostView {
  const { host } = context;
  const grouped = catalogSessionGroups(source.sessions, host.catalogProjectGrouping);
  const page = (sectionId: string, sessions: readonly SessionCatalogSession[]): CatalogPageView => {
    const expanded = pageExpanded(host, sectionId);
    return {
      sectionId,
      rows: (expanded ? sessions : sessions.slice(0, CATALOG_SESSION_GROUP_LIMIT)).map((session) =>
        readRow(context, catalog, source, session),
      ),
      total: sessions.length,
      toggle:
        sessions.length > CATALOG_SESSION_GROUP_LIMIT
          ? {
              expanded,
              label: t(expanded ? "chat.messages.showLess" : "chat.selectors.loadMoreSessions"),
            }
          : null,
    };
  };
  return {
    hostId: source.hostId,
    label: source.label,
    heading: source.kind !== "gateway",
    error: source.error && formatUiError(`[${source.error.code}] ${source.error.message}`),
    total: source.sessions.length,
    groups: (grouped?.groups ?? []).map((group) => {
      const section = catalogSection(host, catalog.id, source.hostId, group);
      return {
        key: group.key,
        kind: group.kind,
        label: group.label,
        title: group.title,
        collapsed: section.collapsedId !== null,
        toggleId: section.collapsedId ?? section.id,
        running: catalogSessionActivity(group.sessions, context.sessions).running,
        total: group.sessions.length,
        page: section.collapsedId === null ? page(section.id, group.sessions) : null,
      };
    }),
    ungrouped: page(
      catalogSection(host, catalog.id, source.hostId).id,
      grouped?.ungrouped ?? source.sessions,
    ),
  };
}

function readRow(
  context: ReadContext,
  catalog: SidebarSessionCatalog,
  source: SessionCatalogHost,
  session: SessionCatalogSession,
): CatalogRowView {
  const { host, agentId, mainKey } = context;
  const catalogKey: CatalogSessionKey = {
    catalogId: catalog.id,
    hostId: source.hostId,
    threadId: session.threadId,
    ...(session.sourceHomeId ? { sourceHomeId: session.sourceHomeId } : {}),
  };
  const key = session.sessionKey ?? buildCatalogSessionKey(catalogKey, agentId);
  const label = session.name || session.threadId;
  const meta = formatSidebarTimestamp(
    normalizeCatalogTimestamp(session.recencyAt ?? session.updatedAt ?? session.createdAt),
  );
  const target = sessionNavigationTarget({
    face: "chat",
    sessionKey: key,
    fallbackAgentId: agentId,
    basePath: host.basePath,
    mainKey,
  });
  const live = context.sessions.get(key);
  return {
    key,
    identityKey: buildCatalogSessionKey(catalogKey),
    catalogKey,
    label,
    meta,
    color: normalizeSessionColorValue(session.color ?? "") || null,
    active: key === context.routeSessionKey,
    running: live
      ? live.isRunVisuallyActive === true
      : session.status === "active" || session.status === "running",
    href: target.href,
    canOpenTerminal: session.canOpenTerminal === true && host.terminalAvailable,
    pullRequest: session.pullRequest,
    session: live,
    menu: menuRequest(catalog, source, session, {
      key: catalogKey,
      agentId,
      navigation: target.options,
      meta,
    }),
  };
}

function menuRequest(
  catalog: SidebarSessionCatalog,
  source: { profileRelation?: SessionCatalogProfileRelation },
  session: SessionCatalogSession,
  known: {
    key: CatalogSessionKey;
    agentId: string;
    navigation: ApplicationNavigationOptions;
    meta: string;
  },
): CatalogSessionMenuRequest {
  return {
    ...known,
    originalUrl: session.originalUrl,
    routeId: "chat",
    profileRelation: source.profileRelation,
    canOpenTerminal: session.canOpenTerminal === true,
    canDelete: session.canArchive && catalog.capabilities.archive,
    name: session.name ?? session.threadId,
    displayName: session.name,
  };
}

type SectionHost = Pick<CatalogViewHost, "catalogProjectGrouping" | "collapsedSessionSections"> & {
  sessionData: Pick<CatalogViewHost["sessionData"], "visibleSessionLimits">;
};
type SessionGroup = NonNullable<ReturnType<typeof catalogSessionGroups>>["groups"][number];

/** The ids are stored with the collapsed sections, so they must not change. */
function catalogSection(
  host: SectionHost,
  catalogId: string,
  hostId: string,
  group?: SessionGroup,
): { id: string; collapsedId: string | null } {
  const scope = `${catalogId}:${hostId}`;
  const grouping = host.catalogProjectGrouping;
  const id = group
    ? `catalog-${group.kind}:${scope}:${group.key}`
    : grouping === "none"
      ? `catalog-host:${scope}`
      : `catalog-${grouping}-ungrouped:${scope}`;
  const legacyId = group?.legacySectionKey && `catalog-project:${scope}:${group.legacySectionKey}`;
  const collapsed = host.collapsedSessionSections;
  return {
    id,
    collapsedId: collapsed.has(id) ? id : legacyId && collapsed.has(legacyId) ? legacyId : null,
  };
}

function pageExpanded(host: SectionHost, sectionId: string): boolean {
  return (host.sessionData.visibleSessionLimits.get(sectionId) ?? 0) > CATALOG_SESSION_GROUP_LIMIT;
}

/**
 * Whether the Gateway has more sessions, unless the loaded ones do not all show yet: one button
 * at a time then offers more.
 */
function hasMoreSessions(host: SectionHost, catalog: SidebarSessionCatalog): boolean {
  if (catalog.hosts.length !== 1) {
    return catalog.hosts.some((source) => Boolean(source.nextCursor));
  }
  if (!catalog.hosts[0]?.nextCursor) {
    return false;
  }
  const source = catalog.visibleHosts[0];
  if (!source || source.sessions.length <= CATALOG_SESSION_GROUP_LIMIT) {
    return true;
  }
  const group = catalogSessionGroups(source.sessions, host.catalogProjectGrouping)?.groups[0];
  if (group && group.sessions.length !== source.sessions.length) {
    return true;
  }
  const section = catalogSection(host, catalog.id, source.hostId, group);
  return section.collapsedId !== null || pageExpanded(host, section.id);
}
