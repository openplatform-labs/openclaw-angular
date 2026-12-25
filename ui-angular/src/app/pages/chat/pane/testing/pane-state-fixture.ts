import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { AgentsListResult, GatewaySessionRow } from "@ui/api/types.ts";
import { createChatAttachmentHandoff } from "@ui/app/chat-attachment-handoff.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { createConnectionBootstrapCoordinator } from "@ui/app/connection-bootstrap.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";
import { onTestFinished, vi } from "vitest";
import {
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY, type GatewayEvent } from "../../../../core/gateway/gateway.service";
import {
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  type LiveHandlers,
} from "../../live-events/testing/live-chat-fixture";
import type { ChatMessageCache } from "../../platform/session-message-cache";
import { SESSION_METHODS } from "../../run-engine/testing/chat-run-host";
import { SEND_METHODS } from "../../send-engine/testing/chat-send-host";
import { createPaneState, type PaneState, type PaneStateOptions } from "../index";

/** Test support only. */
export { SESSION_ID, SESSION_KEY, sessionRow };

let accounts = 0;

type Params = Record<string, unknown>;

type PageOptions = Partial<Omit<PaneStateOptions, "context" | "run" | "send">> & {
  sessionKey?: string;
  run?: Partial<PaneStateOptions["run"]>;
  send?: Partial<PaneStateOptions["send"]>;
};

export function createStore<T>(initial: T) {
  const listeners = new Set<(value: T) => void>();
  return {
    listeners,
    current: initial,
    subscribe(listener: (value: T) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(next: T) {
      this.current = next;
      for (const listener of [...listeners]) {
        listener(next);
      }
    },
  };
}

/**
 * The parts of the application that a pane works with, on a scripted gateway. The sessions list,
 * the connection bootstrap, the submissions and the attachment handoff are the real ones. Any
 * number of panes can be opened on it.
 */
export function createPaneApplication(
  init: {
    rows?: GatewaySessionRow[];
    handlers?: LiveHandlers;
    methods?: string[];
    snapshot?: Partial<ApplicationGatewaySnapshot>;
    /** The model that the agent is set up with. */
    agentModel?: string;
  } = {},
) {
  let rows = init.rows ?? [sessionRow({ status: "done" })];
  const agentsList: AgentsListResult = {
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [
      {
        id: "main",
        kind: "agent",
        model: init.agentModel ? { primary: init.agentModel } : undefined,
      },
    ],
  };
  const rowOf = (key: unknown) => rows.find((row) => row.key === key);
  const handlers: LiveHandlers = {
    "agents.list": () => agentsList,
    "chat.history": ({ sessionKey }) => ({
      messages: [],
      sessionId: rowOf(sessionKey)?.sessionId ?? SESSION_ID,
      sessionInfo: rowOf(sessionKey),
    }),
    "chat.metadata": () => ({ commands: [], models: [] }),
    "chat.send": ({ idempotencyKey }) => ({ runId: idempotencyKey, status: "started" }),
    "models.authStatus": () => ({ ts: 0, providers: [] }),
    "models.list": () => ({ models: [] }),
    "sessions.describe": ({ key }) => ({ session: rowOf(key) ?? null }),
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
  // Drafts and queued messages are stored per account, so every fixture has its own.
  const createClient = (recoveryScope = `pane-account-${(accounts += 1)}`) =>
    Object.assign(gatewayClient(request), {
      recoveryScope,
      recoveryScopeReady: true,
      connectSent: Promise.resolve(true),
      addEventListener: () => () => undefined,
    } satisfies Partial<Record<keyof GatewayBrowserClient, unknown>>);

  const settings = loadSettings();
  const connection = { gatewayUrl: settings.gatewayUrl, token: "", password: "" };
  let snapshot: ApplicationGatewaySnapshot = {
    client: createClient(),
    phase: "connected",
    offlineStable: false,
    hello: gatewayHello([
      ...SESSION_METHODS,
      ...SEND_METHODS,
      "chat.history",
      "chat.startup",
      "sessions.patch",
      ...(init.methods ?? []),
    ]),
    canvasPluginSurfaceUrl: null,
    assistantAgentId: "main",
    sessionKey: SESSION_KEY,
    lastError: null,
    lastErrorCode: null,
    ...init.snapshot,
  };
  const snapshots = createStore(snapshot);
  const events = createStore<GatewayEvent | undefined>(undefined);
  // SAFETY: the pane reads these members of the gateway.
  const gateway = {
    connectionRevision: 0,
    connection,
    get snapshot() {
      return snapshot;
    },
    subscribe: snapshots.subscribe,
    subscribeEvents: events.subscribe,
    setSessionKey: () => undefined,
  } as unknown as ApplicationGateway;
  const publish = (patch: Partial<ApplicationGatewaySnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    snapshots.publish(snapshot);
  };

  const connectionBootstrap = createConnectionBootstrapCoordinator();
  // What the application does before any pane hears of the change.
  const synchronizeBootstrap = ({ phase, client, hello }: ApplicationGatewaySnapshot) => {
    connectionBootstrap.synchronize({ client, connected: phase === "connected" });
    connectionBootstrap.setForegroundRoute(
      resolveChatSnapshotKey(
        { settings: connection, client, agentsList, hello },
        { sessionKey: SESSION_KEY },
      ),
    );
  };
  snapshots.subscribe(synchronizeBootstrap);
  synchronizeBootstrap(snapshot);

  const config = createStore({
    terminalEnabled: false,
    embedSandboxMode: "scripts",
    allowExternalEmbedUrls: false,
    automaticallyFetchFavicons: false,
    assistantIdentity: { name: "Assistant", avatar: null },
  });
  const identity = createStore(undefined);
  const agents = createStore({ agentsList, client: snapshot.client });
  const selection = createStore<{ selectedId: string | null }>({ selectedId: "main" });
  const theme = createStore({ ...settings });
  const placementStartup = createStore(undefined);
  const overlays = createStore({ approvalQueue: [] as unknown[] });
  const agentSelection = {
    get state() {
      return selection.current;
    },
    subscribe: selection.subscribe,
  };
  const sessions = createSessionCapability(gateway, agentSelection, { connectionBootstrap });
  const chatSubmissions = createChatSubmissions();
  const chatAttachmentHandoff = createChatAttachmentHandoff(gateway);
  // SAFETY: these are the members that the pane state and its engines read.
  const context = {
    basePath: "",
    resourceBasePath: "",
    gateway,
    connectionBootstrap,
    sessions,
    chatSubmissions,
    chatAttachmentHandoff,
    config,
    agentSelection,
    agents: {
      get state() {
        return agents.current;
      },
      subscribe: agents.subscribe,
      ensureList: vi.fn(async () => agentsList),
    },
    agentIdentity: { get: () => identity.current, subscribe: identity.subscribe },
    theme: {
      get settings() {
        return theme.current;
      },
      subscribe: theme.subscribe,
    },
    overlays: {
      get snapshot() {
        return overlays.current;
      },
      subscribe: overlays.subscribe,
      reconcileApprovalTerminals: vi.fn(),
    },
    runtimeConfig: { state: {}, subscribe: () => () => undefined, ensureDisplayLoaded: vi.fn() },
    placementStartup: {
      get: () => null,
      hasPendingTurn: () => false,
      hasPendingStoredTurn: () => false,
      subscribe: placementStartup.subscribe,
    },
  } as unknown as ApplicationContext;

  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway }],
  });
  const messageCache: ChatMessageCache = new Map();

  const openPane = (options: PageOptions = {}) => {
    const { sessionKey, run, send, ...others } = options;
    const element = document.createElement("div");
    const dispatched: string[] = [];
    const dispatch = element.dispatchEvent.bind(element);
    element.dispatchEvent = (event) => {
      dispatched.push(event.type);
      return dispatch(event);
    };
    const inputs = {
      sessionKey: sessionKey ?? SESSION_KEY,
      selected: true,
      inputRegion: "page" as const,
    };
    const injector = createPageInjector();
    const denied = vi.fn();
    const pane: PaneState = injector.runInContext(() =>
      createPaneState({
        context,
        element,
        paneId: "pane",
        routeSessionKey: () => inputs.sessionKey,
        selected: () => inputs.selected,
        inputRegion: () => inputs.inputRegion,
        presented: true,
        messageCache,
        ...others,
        run: {
          openSession: () => undefined,
          handOffDraft: () => undefined,
          onDenied: denied,
          ...run,
        },
        send: { canSend: () => true, nativeConversation: () => true, ...send },
      }),
    );
    const close = () => {
      if (!injector.destroyed) {
        injector.destroy();
      }
    };
    closers.push(close);
    return { pane, host: pane.host, element, dispatched, inputs, injector, denied, close };
  };
  const closers: (() => void)[] = [];

  onTestFinished(async () => {
    for (const close of closers) {
      close();
    }
    sessions.dispose();
    chatAttachmentHandoff.dispose();
    connectionBootstrap.reset();
    await vi.dynamicImportSettled();
  });

  return {
    context,
    gateway,
    sessions,
    connectionBootstrap,
    handlers,
    request,
    messageCache,
    config,
    selection,
    theme,
    overlays,
    placementStartup,
    /** Who still listens. The bootstrap and the sessions list of the application stay. */
    listeners: () => ({
      gateway: snapshots.listeners.size,
      events: events.listeners.size,
      config: config.listeners.size,
      identity: identity.listeners.size,
      agents: agents.listeners.size,
      selection: selection.listeners.size,
      theme: theme.listeners.size,
      overlays: overlays.listeners.size,
      placement: placementStartup.listeners.size,
    }),
    createClient,
    openPane,
    setRows: (next: GatewaySessionRow[]) => {
      rows = next;
    },
    calls: (...methods: string[]) =>
      request.mock.calls
        .filter(([method]) => methods.includes(method))
        .map(([method, params]) => ({ method, params: (params ?? {}) as Params })),
    emit: (event: string, payload: Params) =>
      events.publish({ type: "event", event, payload } as GatewayEvent),
    /** A frame of a run in a session. */
    chat: (runId: string, state: string, more: Params = {}) =>
      events.publish({
        type: "event",
        event: "chat",
        payload: { sessionKey: SESSION_KEY, runId, state, ...more },
      } as GatewayEvent),
    publish,
    disconnect: () => publish({ phase: "reconnecting" }),
    /** Like the gateway store, puts the foreground reply first before it announces the client. */
    reconnect(patch: Partial<ApplicationGatewaySnapshot> = {}) {
      const next = patch.client ?? snapshot.client;
      if (snapshot.phase === "reconnecting" && next) {
        connectionBootstrap.prioritizeReconnect(next);
      }
      publish({ phase: "connected", ...patch });
    },
  };
}

export type PaneApplication = ReturnType<typeof createPaneApplication>;
export type OpenedPane = ReturnType<PaneApplication["openPane"]>;
