import type { SessionCatalogSession } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import type {
  CatalogSessionMenuRequest,
  SidebarSessionCatalog,
} from "@ui/components/app-sidebar-session-catalogs.ts";
import type { SidebarSessionMutationScope } from "@ui/components/app-sidebar-session-types.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { vi } from "vitest";
import type { CatalogViewHost } from "../catalog-view-model";

/** Test support only. */
export function catalogSession(
  threadId: string,
  extra: Partial<SessionCatalogSession> = {},
): SessionCatalogSession {
  return {
    threadId,
    name: threadId,
    status: "idle",
    archived: false,
    canContinue: true,
    canArchive: true,
    ...extra,
  };
}

export function catalog(
  sessions: SessionCatalogSession[],
  extra: Partial<SidebarSessionCatalog> = {},
  hostExtra: Partial<SidebarSessionCatalog["hosts"][number]> = {},
): SidebarSessionCatalog {
  const hosts = [
    {
      hostId: "gateway:local",
      label: "Local Codex",
      kind: "gateway" as const,
      connected: true,
      sessions,
      ...hostExtra,
    },
  ];
  return {
    id: "codex",
    label: "Codex",
    capabilities: { continueSession: true, archive: true },
    hosts,
    visibleHosts: hosts,
    ...extra,
  };
}

export const menuRequest: CatalogSessionMenuRequest = {
  key: { catalogId: "codex", hostId: "gateway:local", threadId: "thread-1", sourceHomeId: "home" },
  agentId: "main",
  routeId: "chat",
  navigation: { pathname: "/chat/main/catalog" },
  canOpenTerminal: true,
  canDelete: true,
  name: "Keep these notes",
  displayName: " Keep these notes ",
  meta: "now",
};

export function catalogHost(
  catalogs: SidebarSessionCatalog[] = [],
  scopes: readonly string[] = ["operator.read", "operator.write"],
) {
  const collapsed = new Set<string>();
  const limits = new Map<string, number>();
  const snapshot = { phase: "connected", hello: gatewayHelloForMethods([], [...scopes]) };
  // SAFETY: the catalog logic reads only the members below.
  const context = {
    basePath: "",
    gateway: { snapshot },
    agentSelection: { state: { selectedId: "main", scopeId: "main" }, set: vi.fn() },
    agents: { state: { agentsList: null } },
    sessions: { state: { result: null } },
    router: { getState: () => ({ matches: [], pendingMatches: [] }) },
  } as unknown as ApplicationContext;
  const mutation = { current: true };
  // SAFETY: a mutation only hands its scope back to the session data, which is mocked.
  const scope = {
    context,
    signal: new AbortController().signal,
  } as unknown as SidebarSessionMutationScope;
  const host = {
    activeRouteId: "chat" as CatalogViewHost["activeRouteId"],
    basePath: "",
    catalogOpenTarget: "viewer" as CatalogViewHost["catalogOpenTarget"],
    catalogProjectGrouping: "project" as CatalogViewHost["catalogProjectGrouping"],
    catalogSessionRows: vi.fn<CatalogViewHost["catalogSessionRows"]>(() => new Map()),
    collapsedSessionSections: collapsed,
    configuredMainKey: () => "main",
    connected: true,
    expandedAgentId: () => "main",
    getRouteSessionKey: vi.fn(() => ""),
    listedSessionCatalogs: () => catalogs,
    onNavigate: vi.fn(),
    prepareSessionNavigation: vi.fn(),
    readNewSessionAccess: () => ({
      allowed: true as const,
      requiredScope: "operator.write" as const,
    }),
    readSessionMutationAccess: () => ({
      allowed: true as const,
      requiredScope: "operator.write" as const,
    }),
    sessionDataContext: context,
    terminalAvailable: true,
    setVisibleSessionLimit: (id: string, limit: number) => limits.set(id, limit),
    sessionData: {
      archiveSessionCatalog: vi.fn(async () => {}),
      beginSessionMutation: vi.fn(() => (mutation.current ? scope : null)),
      importSessionCatalog: vi.fn<CatalogViewHost["sessionData"]["importSessionCatalog"]>(),
      isSessionMutationScopeCurrent: () => mutation.current,
      loadingMoreSessionCatalogIds: new Set<string>(),
      sessionScopeGeneration: 1,
      visibleSessionLimits: limits,
    },
  };
  return { collapsed, host, mutation, snapshot };
}
