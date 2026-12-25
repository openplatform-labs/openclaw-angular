import type { ApplicationContext } from "@ui/app/context.ts";
import type { AuthenticatedUser } from "@ui/app/user-profile.ts";
import type { RoleDefinition } from "@ui/pages/roles/role-catalog.ts";
import { vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
} from "../../../core/adapters/testing/gateway-fixture";
import type { RoleProfile } from "../state/roles.state";

/** Test support only: a config with roles, the people of a Gateway, and what is sent to it. */

type Config = Record<string, unknown>;
type AgentRow = { id: string; name?: string; identity?: { name: string } };

export const WRITER: RoleDefinition = {
  sessions: { others: "none" },
  agents: "*",
  scopes: ["operator.sessions.write"],
};
export const ADMIN: RoleDefinition = {
  sessions: { others: "write" },
  agents: "*",
  scopes: ["operator.admin"],
};

export function person(id: string, role?: string, more: Partial<RoleProfile> = {}): RoleProfile {
  return {
    id,
    displayName: id.charAt(0).toUpperCase() + id.slice(1),
    avatarMime: null,
    mergedInto: null,
    createdAt: 1,
    updatedAt: 1,
    emails: [],
    githubIdentity: null,
    hasAvatar: false,
    ...(role ? { role, effectiveRole: role, roleSource: "assigned" as const } : {}),
    ...more,
  };
}

const isObject = (value: unknown): value is Config =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A JSON merge patch, as config.patch applies it. */
function merge(base: Config, patch: Config): Config {
  const next = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) {
      delete next[key];
    } else {
      const before = next[key];
      next[key] = isObject(value) ? merge(isObject(before) ? before : {}, value) : value;
    }
  }
  return next;
}

export function rolesConfig(
  definitions: Record<string, RoleDefinition>,
  more: Config = {},
): Config {
  return { gateway: { roles: { definitions, ...more } } };
}

export type RolesContextOptions = {
  config?: Config | null;
  people?: RoleProfile[];
  agents?: AgentRow[];
  self?: string;
  scopes?: readonly string[];
};

export function createRolesContext(options: RolesContextOptions = {}) {
  const log: string[] = [];
  let people = options.people ?? [];
  /** Answers instead of the default ones, for example to fail or to wait. */
  const answers = new Map<string, (params: unknown) => unknown>();
  const request = vi.fn(async (method: string, params: unknown): Promise<unknown> => {
    if (method !== "users.list") log.push(`${method} ${JSON.stringify(params)}`);
    const answer = answers.get(method);
    if (answer) return answer(params);
    if (method === "users.list") return { profiles: people };
    if (method === "users.setRole") {
      const { profileId, role } = params as { profileId: string; role: string };
      people = people.map((entry) =>
        entry.id === profileId ? person(entry.id, role, { displayName: entry.displayName }) : entry,
      );
      return {};
    }
    throw new Error(`Unexpected request ${method}`);
  });
  const self = options.self
    ? ({ id: options.self, name: options.self } as AuthenticatedUser)
    : null;
  const fixture = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello(["config.patch", "users.list"], options.scopes),
    ...(self ? { selfUser: self } : {}),
  });

  const config = options.config === undefined ? rolesConfig({ writer: WRITER }) : options.config;
  const configListeners = new Set<() => void>();
  const snapshot = (value: Config, revision: number) => ({
    config: value,
    sourceConfig: value,
    hash: `hash-${revision}`,
    valid: true,
  });
  let revision = 1;
  const state = {
    configSnapshot: config ? snapshot(config, revision) : null,
    configLoading: false,
    configSaving: false,
    lastError: null as string | null,
  };
  const publishConfig = () => [...configListeners].forEach((listener) => listener());
  const setConfig = (value: Config) => {
    state.configSnapshot = snapshot(value, (revision += 1));
    publishConfig();
  };
  /** Set to refuse or to delay the next patches. */
  const patching: { answer: () => Promise<boolean> } = { answer: async () => true };
  const runtimeConfig = {
    state,
    canSet: true,
    canApply: true,
    canPatch: true,
    canOpenFile: false,
    subscribe: (listener: () => void) => {
      configListeners.add(listener);
      return () => configListeners.delete(listener);
    },
    ensureLoaded: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
    patchFromSnapshot: vi.fn(
      async (
        build: (base: Config) => {
          error?: string;
          options?: { raw: Config; note?: string; canDispatch?: () => boolean };
        },
      ) => {
        const base = state.configSnapshot?.sourceConfig ?? {};
        const built = build(base);
        if (!built.options) {
          state.lastError = built.error ?? null;
          return false;
        }
        const { raw, note, canDispatch } = built.options;
        if (canDispatch && !canDispatch()) return false;
        log.push(`config.patch ${note}`);
        if (!(await patching.answer())) return false;
        setConfig(merge(base, raw));
        return true;
      },
    ),
  };

  const agentListeners = new Set<() => void>();
  const agentsList = { agents: options.agents ?? [{ id: "main", name: "Main" }] };
  const navigate = vi.fn();
  // SAFETY: the roles page reads only these members of the application.
  const context = {
    basePath: "",
    navigate,
    gateway: Object.assign(fixture.gateway, { connection: { gatewayUrl: "" } }),
    runtimeConfig,
    agents: {
      state: { agentsList },
      subscribe: (listener: () => void) => {
        agentListeners.add(listener);
        return () => agentListeners.delete(listener);
      },
    },
  } as unknown as ApplicationContext;
  return {
    context,
    connection: fixture,
    request,
    answers,
    patching,
    runtimeConfig,
    navigate,
    /** The writes, in the order in which they were sent. */
    log,
    setConfig,
    config: () => state.configSnapshot?.sourceConfig,
    publishConfig,
    setPeople: (next: RoleProfile[]) => {
      people = next;
    },
    setAgents: (next: AgentRow[]) => {
      agentsList.agents = next;
      [...agentListeners].forEach((listener) => listener());
    },
    /** Another connection of the same browser, as after the own role has changed. */
    reconnect: () => {
      fixture.publish({ phase: "reconnecting" });
      fixture.publish({ phase: "connected", client: gatewayClient(request) });
    },
  };
}
