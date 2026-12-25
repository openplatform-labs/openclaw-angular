import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import type { PresenceEntry } from "@ui/api/types.ts";
import type { AgentRosterRow } from "../agent-options";

/** Test and gallery support only: the members of the application that this folder reads. */
export type IdentityContextOptions = {
  agents?: readonly AgentRosterRow[];
  sessions?: readonly GatewaySessionRow[];
  presence?: readonly PresenceEntry[];
  methods?: readonly string[];
  scopes?: readonly string[];
  phase?: ApplicationGatewaySnapshot["phase"];
  /** Answers the requests. By default they never end. */
  request?: (method: string, params: unknown) => unknown;
  navigate?: (...args: unknown[]) => void;
};

function createEvents<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    subscribe: (listener: (value: T) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    emit: (value: T) => [...listeners].forEach((listener) => listener(value)),
  };
}

export function createIdentityContext(options: IdentityContextOptions = {}) {
  const { agents = [], sessions = [], presence = [], phase = "connected" } = options;
  const changes = createEvents<void>();
  const events = createEvents<{ event: string; payload: unknown }>();
  const routes = createEvents<void>();
  const selections = createEvents<void>();
  const request = async (method: string, params: unknown) =>
    options.request ? options.request(method, params) : new Promise<never>(() => undefined);
  const hello = {
    auth: { role: "operator", scopes: options.scopes ?? ["operator.admin"] },
    features: { methods: options.methods ?? ["agents.create", "agents.avatar.generate"] },
    snapshot: { presence },
  };
  // SAFETY: this folder only reads the members above.
  let snapshot = { client: { request }, phase, hello } as unknown as ApplicationGatewaySnapshot;
  const selection = {
    state: { selectedId: null as string | null, scopeId: null as string | null },
    intentRevision: 0,
    subscribe: selections.subscribe,
    set: (id: string | null) => {
      selection.state = { selectedId: id, scopeId: id };
      selections.emit();
    },
    setScope: (scopeId: string | null) => {
      selection.state = { ...selection.state, scopeId };
      selections.emit();
    },
  };
  const agentsList = {
    defaultId: agents[0]?.id ?? "main",
    mainKey: "main",
    scope: "agent",
    agents,
  };
  const scope = {};
  let location = { pathname: "/", search: "" };
  const context = {
    basePath: "",
    navigate: options.navigate ?? (() => undefined),
    gateway: {
      connectionRevision: 0,
      connection: { gatewayUrl: "" },
      setSessionKey: () => undefined,
      get snapshot() {
        return snapshot;
      },
      subscribe: changes.subscribe,
      subscribeEvents: events.subscribe,
    },
    router: { getState: () => ({ location }), subscribe: routes.subscribe },
    agents: { state: { agentsList }, subscribe: () => () => undefined },
    agentIdentity: {
      get: () => undefined,
      ensure: () => undefined,
      subscribe: () => () => undefined,
    },
    agentSelection: selection,
    config: { current: {}, subscribe: () => () => undefined },
    sessions: {
      captureConnectionScope: () => scope,
      isConnectionScopeCurrent: () => snapshot.phase === "connected",
      observeList: (_query: unknown, listener: (list: unknown) => void) => ({
        refresh: async () =>
          listener({ result: { sessions }, loading: false, error: null, readSucceeded: true }),
        dispose: () => undefined,
      }),
    },
  } as unknown as ApplicationContext;
  return {
    context,
    selection: context.agentSelection,
    /** Another state of the connection. */
    emit(patch: Partial<ApplicationGatewaySnapshot>): void {
      snapshot = { ...snapshot, ...patch };
      changes.emit();
    },
    present(entries: readonly PresenceEntry[]): void {
      events.emit({ event: "presence", payload: { presence: entries } });
    },
    goTo(pathname: string): void {
      location = { pathname, search: "" };
      routes.emit();
    },
  };
}
