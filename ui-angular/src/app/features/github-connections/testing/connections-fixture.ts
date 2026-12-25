import { createChangeListeners } from "@openclaw-src/shared/listeners.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ToolsGitHubStatusResult } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { vi, type Mock } from "vitest";
import { createRoot, flush } from "../../../pages/agents/state/testing/page-root";
import {
  createGitHubAgentConnection,
  createGitHubConnections,
  type GitHubAgentConnection,
} from "../github-connections";

type Scope = "system" | "agent";
export type StatusParams = { agentId?: string; selectedScope?: Scope };

/** From ui/src/pages/profile/profile-rpc.test-support.ts, which has no declarations here. */
export const disconnected = {
  state: "disconnected",
  generation: null,
  account: null,
  accessExpiresAtMs: null,
  refreshState: "not_applicable",
  pending: null,
};
export const systemFacts: ToolsGitHubStatusResult["effective"] = {
  source: "system-configured",
  credentialKind: "managed-oauth",
  credentialState: "available",
  account: { login: "system-account" },
  gitAuthor: { name: null, email: null },
  evidence: "github-api",
  accessExpiresAtMs: null,
  refreshState: "available",
  oauthScopes: [],
  repositoryGrants: "unknown",
};
export const personalStatus = { personal: disconnected, system: systemFacts };

export function statusFor(
  params: StatusParams | undefined,
  effective = systemFacts,
): ToolsGitHubStatusResult {
  const selectedScope = params?.selectedScope ?? "system";
  const configured = selectedScope === "system" || effective.source === "agent-override";
  return {
    agentId: params?.agentId ?? "main",
    selectedScope,
    selected: { scope: selectedScope, configured, identity: configured ? effective : null },
    effective,
  };
}
export const statusRequest = (effective = systemFacts) =>
  vi.fn(async (method: string, params?: StatusParams) =>
    method === "users.github.status" ? personalStatus : statusFor(params, effective),
  );

/** A stand-in for the application, with the owners that the connections read. */
export function createConnectionsContext(
  scopes: readonly string[],
  profileId: string | null,
  request: Mock,
  config: Record<string, unknown> | null = null,
) {
  const { gateway, publish } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      // SAFETY: the identities use only the request method of their client.
      client: { request } as unknown as GatewayBrowserClient,
      phase: "connected",
      hello: gatewayHelloForMethods([], scopes),
      selfUser: profileId ? { id: profileId } : null,
    } as Partial<ApplicationGatewaySnapshot>),
  );
  const rosterChanges = createChangeListeners();
  const configChanges = createChangeListeners();
  const agents = {
    state: {
      agentsList: {
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender" as const,
        agents: [
          { id: "main", name: "Clawd" },
          { id: "research", name: "Research" },
        ] as { id: string; name?: string; kind?: "system" }[],
      },
    },
    subscribe: rosterChanges.subscribe,
  };
  const runtimeConfig = {
    state: { configForm: config },
    subscribe: configChanges.subscribe,
    ensureLoaded: vi.fn(async () => undefined),
    runExternalMutation: vi.fn(),
  };
  // SAFETY: the owners that the connections read.
  const context = {
    gateway,
    agents,
    settingsAgentSelection: createAgentSelectionCapability(gateway, agents, undefined, undefined, {
      requireConfiguredAgent: true,
    }),
    runtimeConfig,
  } as unknown as ApplicationContext;
  return {
    context,
    runtimeConfig,
    agents,
    notifyAgents: rosterChanges.publish,
    notifyConfig: configChanges.publish,
    replaceProfile(id: string) {
      gateway.snapshot.selfUser = { ...gateway.snapshot.selfUser!, id };
      publish(gateway.snapshot);
    },
    emit(next: Partial<ApplicationGatewaySnapshot>) {
      publish({ ...gateway.snapshot, ...next });
    },
  };
}

/** The connections without a view. */
export function mountConnections(...options: Parameters<typeof createConnectionsContext>) {
  const source = createConnectionsContext(...options);
  const connections = createRoot(() => createGitHubConnections(source.context));
  const rows = new Map<string, { row: GitHubAgentConnection; unmount: () => void }>();
  /** Creates and removes the rows as the view does. */
  const settle = () => {
    const present = new Set(connections.agents().map((agent) => agent.id));
    for (const agent of connections.agents()) {
      if (!rows.has(agent.id)) {
        rows.set(
          agent.id,
          createRoot((unmount) => ({
            row: createGitHubAgentConnection(connections, () => agent),
            unmount,
          })),
        );
      }
    }
    for (const [id, { unmount }] of rows) {
      if (!present.has(id)) {
        unmount();
        rows.delete(id);
      }
    }
    flush();
  };
  settle();
  return {
    ...source,
    connections,
    settle,
    row(id: string): GitHubAgentConnection {
      settle();
      const entry = rows.get(id);
      if (!entry) {
        throw new Error(`No row for ${id}`);
      }
      return entry.row;
    },
    rowIds: () => {
      settle();
      return [...rows.keys()];
    },
    replaceProfile(id: string) {
      source.replaceProfile(id);
      settle();
    },
    emit(next: Partial<ApplicationGatewaySnapshot>) {
      source.emit(next);
      settle();
    },
  };
}
