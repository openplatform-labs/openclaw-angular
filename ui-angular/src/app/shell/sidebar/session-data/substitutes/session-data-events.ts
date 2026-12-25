import { SIDEBAR_SESSION_ROSTER_LIMIT } from "@openclaw-src/shared/session-list-limits.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import type {
  SidebarSessionMutationScope,
  SidebarSessionOwnerFilter,
  SidebarSessionStatusFilter,
} from "@ui/components/app-sidebar-session-types.ts";
import type { AgentCapability } from "@ui/lib/agents/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { CATALOG_SESSION_CONTINUED_EVENT } from "@ui/lib/sessions/catalog-key.ts";
import type {
  SessionCapability,
  SessionListOptions,
  SessionListSnapshot,
} from "@ui/lib/sessions/index.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { showToast } from "@ui/lib/toast.ts";
import { lazyModule } from "../lazy-module";

/**
 * Substitute for ui/src/components/session-data-events.ts, the subscriptions of the sidebar's
 * session data. Only the lazy import of the paging module is different.
 */

/** Pages of a filtered or roster list that were loaded after the first one. */
export type SidebarContinuation = {
  readonly pendingLineage: ReadonlySet<string>;
  scope: SessionListOptions;
  error: string | null;
  synchronize(snoozeExpired?: boolean): void;
  publish(): void;
  project(base: SessionListSnapshot): SessionListSnapshot;
  loadMore(disclose: boolean): Promise<boolean | undefined>;
  dispose(): void;
};

export const loadSidebarPagination = lazyModule(() =>
  retryControlUiImport(() => import("@ui/components/app-sidebar-session-paging.ts")),
);

export function subscribeSessionCatalogBrowserEvents(
  onContinued: EventListener,
  onPageActivation: EventListener,
): () => void {
  const stops = [
    listen(document, CATALOG_SESSION_CONTINUED_EVENT, onContinued),
    listen(document, "visibilitychange", onPageActivation),
  ];
  return () => stops.forEach((stop) => stop());
}

type SidebarSessionListOwner = {
  readonly context: ApplicationContext | undefined;
  sessionResultsByAgent: Record<string, NonNullable<SessionListSnapshot["result"]>>;
  sessionsResult: SessionListSnapshot["result"];
  readonly sidebarContinuation?: SidebarContinuation;
  sessionsAgentId: SessionListSnapshot["agentId"];
  sessionsLoading: boolean;
  sessionsStartupPending?: boolean;
  sessionMutationError: string | null;
  requestSessionDataUpdate(): void;
};

export function publishScopedSessionError(
  owner: SidebarSessionListOwner & {
    isSessionMutationScopeCurrent(scope: SidebarSessionMutationScope): boolean;
  },
  scope: SidebarSessionMutationScope,
  error: unknown,
): void {
  if (!owner.isSessionMutationScopeCurrent(scope)) {
    return;
  }
  const message = formatUiError(error);
  owner.sessionMutationError = message;
  showToast({ severity: "error", placement: "top-right", message });
}

/** Drops the session results of agents that left the roster. */
export function subscribeSidebarAgentSessionCaches(
  agents: AgentCapability,
  owner: SidebarSessionListOwner,
  notify: () => void,
): () => void {
  const synchronize = () => {
    const roster = agents.state.agentsList;
    if (!roster) {
      return;
    }
    const known = new Set(roster.agents.map((agent) => normalizeAgentId(agent.id)));
    const entries = Object.entries(owner.sessionResultsByAgent);
    const retained = entries.filter(([agentId]) => known.has(agentId));
    if (retained.length !== entries.length) {
      owner.sessionResultsByAgent = Object.fromEntries(retained);
    }
    if (owner.sessionsAgentId && !known.has(normalizeAgentId(owner.sessionsAgentId))) {
      owner.sessionsResult = null;
      owner.sessionsAgentId = null;
    }
  };
  synchronize();
  return agents.subscribe(() => {
    synchronize();
    notify();
  });
}

type SidebarSessionQueryOwner = {
  sidebarSessionOwnerFilter(): SidebarSessionOwnerFilter;
  sidebarSessionStatusFilter(): SidebarSessionStatusFilter;
};

export function hasSidebarListFilter(owner: SidebarSessionQueryOwner): boolean {
  const { ownerId, involvingMe } = owner.sidebarSessionOwnerFilter();
  return owner.sidebarSessionStatusFilter() !== "active" || Boolean(ownerId || involvingMe);
}

export function sidebarSessionListQuery(owner: SidebarSessionQueryOwner, agentId: string) {
  const { ownerId, involvingMe } = owner.sidebarSessionOwnerFilter();
  return {
    source: "sidebar",
    excludeDock: true,
    ownerId: involvingMe ? undefined : ownerId || undefined,
    involvingMe: involvingMe || undefined,
    agentId,
    archivedFilter: owner.sidebarSessionStatusFilter(),
    limit: SIDEBAR_SESSION_ROSTER_LIMIT,
    rowMode: "sidebar",
    includeDerivedTitles: true,
    includeLastMessage: true,
  } as const;
}

export function publishSidebarSessionList(
  owner: SidebarSessionListOwner,
  base: SessionListSnapshot,
): void {
  const snapshot = owner.sidebarContinuation?.project(base) ?? base;
  const { result, agentId } = snapshot;
  owner.sessionsResult = result;
  owner.sessionsAgentId = agentId;
  owner.sessionsLoading = snapshot.loading;
  owner.sessionsStartupPending = snapshot.startupPending === true;
  if (!result || !agentId) {
    return;
  }
  const key = normalizeAgentId(agentId);
  if (owner.sessionResultsByAgent[key] !== result) {
    owner.sessionResultsByAgent = { ...owner.sessionResultsByAgent, [key]: result };
  }
}

export function subscribeFilteredSidebarSessions(
  owner: SidebarSessionListOwner & { primarySessionListError: string | null },
  sessions: SessionCapability,
  scope: SessionListOptions,
  isCurrent: () => boolean,
): () => void {
  const bootstrap = owner.context?.connectionBootstrap;
  let previousError: string | null | undefined;
  const apply = (snapshot: SessionListSnapshot) => {
    // While offline an empty snapshot would clear rows that are still worth showing.
    const offline = owner.context?.gateway.snapshot.phase !== "connected";
    if (!isCurrent() || (offline && !snapshot.result)) {
      return;
    }
    publishSidebarSessionList(owner, snapshot);
    if (snapshot.error !== previousError) {
      previousError = snapshot.error;
      owner.primarySessionListError = snapshot.error;
    }
    owner.requestSessionDataUpdate();
  };
  const unsubscribe = sessions.subscribeList(scope, apply);
  apply(sessions.listSnapshot(scope));
  const stop = () => {
    bootstrap?.cancelQueued(stop);
    unsubscribe();
    owner.sessionsStartupPending = false;
    owner.primarySessionListError = null;
  };
  return stop;
}

/** Refreshes the filtered list when the connection has room, unless it was replaced by then. */
export function scheduleFilteredSidebarSessions(
  owner: Pick<SidebarSessionListOwner, "context"> & {
    readonly isSessionDataHostConnected: boolean;
    refreshSidebarSessions(): Promise<void>;
  },
  readSubscription: () => (() => void) | null,
): Promise<void> {
  const { context } = owner;
  const subscription = readSubscription();
  if (!context || !subscription) {
    return Promise.resolve();
  }
  return context.connectionBootstrap.run(
    subscription,
    async () => {
      if (
        owner.context === context &&
        readSubscription() === subscription &&
        owner.isSessionDataHostConnected
      ) {
        await owner.refreshSidebarSessions();
      }
    },
    { background: true },
  );
}

type SessionGatewayEventOwner = {
  publishPresence(payload: unknown): void;
  handleSessionCatalogHostEvent(payload: unknown): void;
};

export function subscribeSessionDataGatewayEvents(
  gateway: ApplicationContext["gateway"],
  owner: SessionGatewayEventOwner,
): () => void {
  return gateway.subscribeEvents(({ event, payload }) => {
    if (event === "presence") {
      owner.publishPresence(payload);
    } else if (
      event === "sessions.catalog.host" &&
      canCallGatewayMethod(gateway.snapshot, "sessions.catalog.list", "operator.read")
    ) {
      owner.handleSessionCatalogHostEvent(payload);
    }
  });
}
