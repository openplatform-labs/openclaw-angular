import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { AgentsListResult, GatewaySessionRow } from "@ui/api/types.ts";
import { createConnectionBootstrapCoordinator } from "@ui/app/connection-bootstrap.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";
import { onTestFinished, vi } from "vitest";
import {
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY, type GatewayEvent } from "../../../../core/gateway/gateway.service";
import { createChatRunEngine, type ChatRunEngine } from "../../run-engine";
import { createRunHost, SESSION_METHODS } from "../../run-engine/testing/chat-run-host";
import { createChatLiveEvents, type ChatLiveEvents } from "../chat-live-events";
import type { ChatLiveContext, ChatLiveHooks } from "../live-options";

/** Test support only. */
export const SESSION_KEY = "agent:main:main";
export const SESSION_ID = "session-1";

let accounts = 0;

type Params = Record<string, unknown>;
export type LiveHandlers = Record<string, (params: Params) => unknown>;

export function sessionRow(patch: Partial<GatewaySessionRow> = {}): GatewaySessionRow {
  return {
    key: SESSION_KEY,
    agentId: "main",
    kind: "direct",
    sessionId: SESSION_ID,
    updatedAt: 1,
    hasActiveRun: false,
    activeRunIds: [],
    ...patch,
  };
}

/** The row of a session while `runId` works in it. */
export const runningRow = (runId: string, patch: Partial<GatewaySessionRow> = {}) =>
  sessionRow({
    hasActiveRun: true,
    activeRunIds: [runId],
    lastRunId: runId,
    status: "running",
    startedAt: 1,
    ...patch,
  });

export const message = (role: string, text: string, more: Params = {}) => ({
  role,
  content: [{ type: "text", text }],
  timestamp: 1,
  ...more,
});

export const saved = (role: string, text: string, seq: number, runId?: string) =>
  message(role, text, { __openclaw: { id: `entry-${seq}`, seq, ...(runId ? { runId } : {}) } });

type LiveChatParts = {
  host: ChatPageHost;
  engine: ChatRunEngine;
  gateway: ReturnType<typeof createLiveGateway>["store"];
  connectionBootstrap: ReturnType<typeof createConnectionBootstrapCoordinator>;
};

/**
 * A pane state with the run engine and live events on a scripted gateway. The sessions list and
 * the connection bootstrap are the real ones.
 */
export function createLiveChat(
  init: {
    handlers?: LiveHandlers;
    rows?: GatewaySessionRow[];
    methods?: string[];
    host?: Partial<ChatPageHost>;
    hooks?: ChatLiveHooks;
    /** Creates the pane's other parts, in its context and before the connection is applied. */
    join?: (parts: LiveChatParts) => void;
    snapshot?: Partial<ApplicationGatewaySnapshot>;
    sessionKey?: string;
  } = {},
) {
  let rows = init.rows ?? [sessionRow()];
  const handlers: LiveHandlers = {
    "agents.list": () => agentsList,
    "chat.history": () => ({ messages: [], sessionId: SESSION_ID, sessionInfo: rows[0] }),
    "chat.metadata": () => ({ commands: [], models: [] }),
    "models.authStatus": () => ({ ts: 0, providers: [] }),
    "models.list": () => ({ models: [] }),
    "sessions.describe": ({ key }) => ({ session: rows.find((row) => row.key === key) ?? null }),
    "sessions.list": () => ({
      ts: 1,
      path: "(multiple)",
      count: rows.length,
      defaults: { modelProvider: null, model: null, contextTokens: null },
      sessions: rows,
    }),
    "sessions.messages.subscribe": ({ key }) => ({ key }),
    "sessions.subscribe": () => ({ subscribed: true }),
    ...init.handlers,
  };
  const request = vi.fn<RequestHandler>(
    (method, params, options) =>
      new Promise((resolve, reject) => {
        options?.signal?.addEventListener("abort", () => reject(options.signal?.reason));
        const handler =
          handlers[method] ?? (method === "chat.startup" ? handlers["chat.history"] : undefined);
        Promise.resolve()
          .then(() => (handler ? handler((params ?? {}) as Params) : {}))
          .then(resolve, reject);
      }),
  );
  // Queued messages are shared per account, so every fixture has its own.
  const createClient = (recoveryScope = `account-${(accounts += 1)}`) =>
    Object.assign(gatewayClient(request), {
      recoveryScope,
      recoveryScopeReady: true,
      connectSent: Promise.resolve(true),
    } satisfies Partial<Record<keyof GatewayBrowserClient, unknown>>);
  const client = createClient();
  const agentsList: AgentsListResult = {
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [{ id: "main", kind: "agent" }],
  };

  const gateway = createLiveGateway({
    client,
    phase: "connected",
    offlineStable: false,
    hello: gatewayHello([
      ...SESSION_METHODS,
      "chat.history",
      "chat.startup",
      ...(init.methods ?? []),
    ]),
    canvasPluginSurfaceUrl: null,
    assistantAgentId: "main",
    sessionKey: SESSION_KEY,
    lastError: null,
    lastErrorCode: null,
    ...init.snapshot,
  });
  const connectionBootstrap = createConnectionBootstrapCoordinator();
  // What the application does before any pane hears of the change.
  const synchronizeBootstrap = ({ phase, client: next, hello }: ApplicationGatewaySnapshot) => {
    connectionBootstrap.synchronize({ client: next, connected: phase === "connected" });
    connectionBootstrap.setForegroundRoute(
      resolveChatSnapshotKey(
        { settings: gateway.store.connection, client: next, agentsList, hello },
        { sessionKey: init.sessionKey ?? SESSION_KEY },
      ),
    );
  };
  gateway.store.subscribe(synchronizeBootstrap);
  synchronizeBootstrap(gateway.store.snapshot);
  // What the panes subscribe to besides the gateway and the sessions list.
  const config = createLiveStore({
    terminalEnabled: false,
    embedSandboxMode: "scripts",
    allowExternalEmbedUrls: false,
    automaticallyFetchFavicons: false,
  });
  const identity = createLiveStore(undefined);
  const agents = createLiveStore({ agentsList });
  const agentSelection = {
    state: { selectedId: "main" as string | null },
    subscribe: () => () => undefined,
  };
  const sessions = createSessionCapability(
    // SAFETY: the sessions list reads the snapshot and the connection, and subscribes.
    gateway.store as unknown as Parameters<typeof createSessionCapability>[0],
    agentSelection,
    { connectionBootstrap },
  );
  // SAFETY: these are the members that chat reads from the application context.
  const context = {
    gateway: gateway.store,
    connectionBootstrap,
    agents: {
      get state() {
        return agents.current;
      },
      subscribe: agents.subscribe,
      ensureList: vi.fn(async () => agentsList),
    },
    agentIdentity: { get: () => identity.current, subscribe: identity.subscribe },
    agentSelection,
    config,
  } as unknown as ChatLiveContext;

  const { host } = createRunHost(null, {
    readChatAgentsList: () => agents.current.agentsList,
    renderLifecycle: {
      afterCommit: (work) => work(() => undefined) ?? (() => undefined),
    } as ChatPageHost["renderLifecycle"],
    connectionEpoch: 0,
    hello: null,
    sessionKey: init.sessionKey ?? SESSION_KEY,
    sessions,
    sessionsLoading: false,
    sessionsError: null,
    pendingAbort: null,
    chatSubmitGuards: new Set<string>(),
    canRestoreComposer: () => true,
    // SAFETY: chat reads these settings; the address names the storage of queued messages.
    settings: {
      gatewayUrl: "ws://gateway.test",
      chatShowThinking: true,
      chatShowToolCalls: true,
      chatPersistCommentary: true,
    } as ChatPageHost["settings"],
    observerDigest: null,
    assistantIdentityRequestVersion: 0,
    sidebarLayout: { columns: [] },
    chatModelSwitchPromises: {},
    loadAssistantIdentity: vi.fn(async () => undefined),
    // SAFETY: the live events only ask whether voice Talk is running.
    realtimeTalk: { snapshot: {} } as unknown as ChatPageHost["realtimeTalk"],
    ...init.host,
  });

  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway.store }],
  });
  const injector = createPageInjector();
  const pane = { presented: true, foreground: true };
  const { engine, live } = injector.runInContext(() => {
    let events: ChatLiveEvents | undefined;
    const runEngine = createChatRunEngine({
      paneId: "pane",
      host,
      cachedSession: () => events?.cachedSession(),
      attachmentReads: { readSignal: new AbortController().signal, abortReads: vi.fn() },
      readsReady: () => pane.presented,
      openSession: () => undefined,
      handOffDraft: () => undefined,
      onDenied: () => undefined,
    });
    init.join?.({ host, engine: runEngine, gateway: gateway.store, connectionBootstrap });
    events = createChatLiveEvents({
      host,
      context,
      engine: runEngine,
      presented: () => pane.presented,
      foreground: () => pane.foreground,
      routeSessionKey: () => host.sessionKey,
      hooks: init.hooks,
    });
    return { engine: runEngine, live: events };
  });
  let open = true;
  const close = () => {
    if (open) {
      open = false;
      injector.destroy();
    }
  };
  onTestFinished(async () => {
    close();
    sessions.dispose();
    connectionBootstrap.reset();
    await vi.dynamicImportSettled();
  });

  return {
    host,
    engine,
    live,
    pane,
    close,
    sessions,
    gateway,
    connectionBootstrap,
    config,
    identity,
    agents,
    request,
    handlers,
    client,
    createClient,
    setRows: (next: GatewaySessionRow[]) => {
      rows = next;
    },
    calls: (...methods: string[]) =>
      request.mock.calls.filter(([method]) => methods.includes(method)),
    emit: (event: string, payload: Params) =>
      gateway.emit({ type: "event", event, payload } as GatewayEvent),
    /** A frame of the run in this pane's session. */
    chat: (runId: string, state: string, more: Params = {}) =>
      gateway.emit({
        type: "event",
        event: "chat",
        payload: { sessionKey: host.sessionKey, runId, state, ...more },
      } as GatewayEvent),
    disconnect: () => gateway.publish({ phase: "reconnecting" }),
    /** Like the gateway store, puts the foreground reply first before it announces the client. */
    reconnect(patch: Partial<ApplicationGatewaySnapshot> = {}) {
      const { phase, client: current } = gateway.store.snapshot;
      const next = patch.client ?? current;
      if (phase === "reconnecting" && next) {
        connectionBootstrap.prioritizeReconnect(next);
      }
      gateway.publish({ phase: "connected", ...patch });
    },
  };
}

function createLiveStore<T>(initial: T) {
  const listeners = new Set<(value: T) => void>();
  const store = {
    listeners,
    current: initial,
    subscribe(listener: (value: T) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(next: T) {
      store.current = next;
      for (const listener of [...listeners]) {
        listener(next);
      }
    },
  };
  return store;
}

function createLiveGateway(initial: ApplicationGatewaySnapshot) {
  let snapshot = initial;
  const listeners = new Set<(value: ApplicationGatewaySnapshot) => void>();
  const eventListeners = new Set<(event: GatewayEvent) => void>();
  const add = <T>(set: Set<T>, listener: T) => {
    set.add(listener);
    return () => set.delete(listener);
  };
  return {
    listeners,
    eventListeners,
    store: {
      connectionRevision: 0,
      connection: { gatewayUrl: "ws://gateway.test", token: "", password: "" },
      get snapshot() {
        return snapshot;
      },
      subscribe: (listener: (value: ApplicationGatewaySnapshot) => void) =>
        add(listeners, listener),
      subscribeEvents: (listener: (event: GatewayEvent) => void) => add(eventListeners, listener),
      setSessionKey: () => undefined,
    },
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      snapshot = { ...snapshot, ...patch };
      for (const listener of [...listeners]) {
        listener(snapshot);
      }
    },
    emit(event: GatewayEvent) {
      for (const listener of [...eventListeners]) {
        listener(event);
      }
    },
  };
}
