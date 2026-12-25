import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";

/** Test and gallery support only: the members of the application that this folder reads. */
export type CardsContextOptions = {
  scopes?: readonly string[];
  methods?: readonly string[];
  /** Answers the requests. By default they never end. */
  request?: (method: string, params: unknown, options?: { signal?: AbortSignal }) => unknown;
  markRead?: (id: string, atMs: number) => void;
};

export function createCardsContext(options: CardsContextOptions = {}) {
  const listeners = new Set<() => void>();
  const eventListeners = new Set<(event: { event: string; payload: unknown }) => void>();
  const request = async (
    ...[method, params, init]: Parameters<NonNullable<typeof options.request>>
  ) =>
    options.request ? options.request(method, params, init) : new Promise<never>(() => undefined);
  // SAFETY: this folder only reads the members below.
  let snapshot = {
    client: { request, recoveryScope: "cards", recoveryScopeReady: true },
    phase: "connected",
    hello: {
      auth: { role: "operator", scopes: options.scopes ?? ["operator.admin"] },
      features: { methods: options.methods ?? ["templates.catalog.search"] },
    },
    selfUser: { id: "profile-ada", identity: { type: "profile", id: "profile-ada" } },
    sessionKey: "agent:main:main",
  } as unknown as ApplicationGatewaySnapshot;
  const gateway = {
    connectionRevision: 0,
    connection: { gatewayUrl: location.origin.replace(/^http/u, "ws"), token: "", password: "" },
    get snapshot() {
      return snapshot;
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    subscribeEvents: (listener: (event: { event: string; payload: unknown }) => void) => {
      eventListeners.add(listener);
      return () => void eventListeners.delete(listener);
    },
  };
  return {
    context: {
      basePath: "",
      resourceBasePath: "",
      gateway,
      sidebarAttention: { markAutomationResultRead: options.markRead ?? (() => undefined) },
    } as unknown as ApplicationContext,
    gateway: gateway as unknown as ApplicationGateway,
    /** Another state of the connection. */
    emit(patch: Partial<ApplicationGatewaySnapshot>, revision = gateway.connectionRevision): void {
      snapshot = { ...snapshot, ...patch };
      gateway.connectionRevision = revision;
      [...listeners].forEach((listener) => listener());
    },
    event(event: string, payload: unknown = {}): void {
      [...eventListeners].forEach((listener) => listener({ event, payload }));
    },
  };
}
