import { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import { createChatErrorState } from "@ui/pages/chat/chat-error-state.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { vi, type Mock } from "vitest";
import {
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { projectChatFields } from "../../platform";

/** Test support only. */
export const SEND_METHODS = [
  "chat.abort",
  "chat.pendingInputs.dismiss",
  "chat.send",
  "chat.steerNow",
  "sessions.abort",
  "sessions.patch",
];

export function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => void entries.delete(key),
    setItem: (key, value) => void entries.set(key, value),
  };
}

/** What the Gateway reports for a session without a running turn. The outbox sends only then. */
export const idleHistory = (key = "agent:main:main") => ({
  messages: [],
  sessionInfo: { key, kind: "direct", updatedAt: null, hasActiveRun: false, status: "done" },
});

/** A real client whose account is known, without a socket. */
export function accountClient(request: RequestHandler): GatewayBrowserClient {
  const client = new GatewayBrowserClient({ url: "ws://test.invalid" });
  const connectSent = Promise.resolve(true);
  for (const [name, value] of Object.entries({
    recoveryScope: "test-recovery-scope",
    recoveryScopeReady: true,
    connectSent,
  })) {
    Object.defineProperty(client, name, { configurable: true, get: () => value });
  }
  Object.defineProperty(client, "request", { configurable: true, value: request });
  return client;
}

export function sessionRows(...sessions: GatewaySessionRow[]): SessionsListResult {
  return {
    ts: 1,
    path: "(multiple)",
    count: sessions.length,
    defaults: { modelProvider: null, model: null, contextTokens: null },
    sessions,
  };
}

export interface SendHostOptions {
  respond?: (method: string, params: Record<string, unknown>) => unknown;
  hello?: GatewayHelloOk;
  fields?: Partial<ChatPageHost>;
  /** The connection of an earlier host, for a second pane of the same browser. */
  connection?: { client: GatewayBrowserClient; request: Mock<RequestHandler> };
}

export function createSendHost(options: SendHostOptions = {}) {
  const request =
    options.connection?.request ??
    vi.fn<RequestHandler>(async (method, params) =>
      options.respond
        ? options.respond(method, (params ?? {}) as Record<string, unknown>)
        : method === "models.list"
          ? { models: [] }
          : {},
    );
  const client = options.connection?.client ?? accountClient(request);
  const hello = options.hello ?? gatewayHello(SEND_METHODS);
  const sessions = createSessionCapability(
    {
      snapshot: {
        client,
        phase: "connected",
        hello,
        sessionKey: "agent:main:main",
        assistantAgentId: "main",
        selfUser: null,
      },
      subscribe: () => () => undefined,
      subscribeEvents: () => () => undefined,
    },
    { state: { selectedId: "main" }, subscribe: () => () => undefined },
  );
  const settings = { gatewayUrl: "ws://send-engine.test", lastActiveSessionKey: "" };
  const fields = {
    client,
    connected: true,
    connectionEpoch: 1,
    hello,
    sessions,
    settings,
    applySettings: vi.fn(),
    sessionKey: "agent:main:main",
    currentSessionId: null,
    assistantAgentId: "main",
    agentsList: { defaultId: "main", mainKey: "main", scope: "per-sender", agents: [] },
    agentsSelectedId: "main",
    selectedChatSessionIncognito: false,
    selectedChatSessionArchived: false,
    sessionsResult: null,
    sessionsResultAgentId: null,
    sessionsArchivedFilter: "active",
    sessionsLoading: false,
    sessionsError: null,
    chatSubmissions: createChatSubmissions(),
    chatSubmitGuards: new Set<string>(),
    canRestoreComposer: () => true,
    chatLoading: false,
    chatMessage: "",
    chatMentions: [],
    chatAttachments: [],
    chatReplyTarget: null,
    chatGoalDraftMode: null,
    chatQueue: [],
    chatQueuedEdit: null,
    chatSending: false,
    chatSendingScopeKey: null,
    chatMessages: [],
    chatMessagesBySession: new Map(),
    chatToolMessages: [],
    chatRunId: null,
    chatStream: null,
    chatStreamStartedAt: null,
    chatStreamSegments: [],
    chatVerboseLevel: null,
    chatModelCatalog: [],
    chatModelsLoading: false,
    chatModelCatalogError: null,
    chatComposerFallbackByScope: {},
    chatLocalInputHistoryBySession: {},
    refreshSessionsAfterChat: new Map(),
    toolStreamById: new Map(),
    toolStreamOrder: [],
    toolStreamSyncTimer: null,
    renderLifecycle: { afterCommit: () => () => undefined },
    querySelector: () => null,
    sidebarLayout: { columns: [] },
    basePath: "",
    resourceBasePath: "",
  };
  // SAFETY: a stand-in with the fields that the send pipeline reads.
  const host = Object.assign(
    createChatErrorState(),
    fields,
    options.fields,
  ) as unknown as ChatPageHost;
  host.readChatAgentsList = () => host.agentsList;
  projectChatFields(host);
  return {
    host,
    request,
    client,
    sent: () => request.mock.calls.filter(([method]) => method === "chat.send"),
  };
}
