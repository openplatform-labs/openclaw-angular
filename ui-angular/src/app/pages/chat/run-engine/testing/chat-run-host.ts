import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { createChatErrorState } from "@ui/pages/chat/chat-error-state.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { vi, type Mock } from "vitest";
import { gatewayClient, gatewayHello } from "../../../../core/adapters/testing/gateway-fixture";

/** Test support only. */
export const SESSION_METHODS = [
  "chat.abort",
  "sessions.abort",
  "sessions.branches.switch",
  "sessions.compact",
  "sessions.fork",
  "sessions.reset",
  "sessions.rewind",
];

export type HistoryParams = { cursor?: string; messageId?: string; sessionKey?: string };
export type HistoryHandler = (params: HistoryParams, method: string) => unknown;

/** Like the real client, rejects a request as soon as its signal is aborted. */
export function historyClient(read: HistoryHandler) {
  const request = vi.fn(
    (method: string, params: unknown, options?: { signal?: AbortSignal }): Promise<unknown> =>
      new Promise((resolve, reject) => {
        options?.signal?.addEventListener("abort", () => reject(options.signal?.reason));
        Promise.resolve()
          .then(() =>
            method === "models.list"
              ? { models: [] }
              : read((params ?? {}) as HistoryParams, method),
          )
          .then(resolve, reject);
      }),
  );
  return { client: gatewayClient(request), request };
}

export function sessionCapability() {
  return {
    state: { modelOverrides: {} },
    captureReconcile: vi.fn(() => vi.fn()),
    reconcileMutation: vi.fn(async () => ({ status: "refreshed" })),
    reconcileRunTerminal: vi.fn(() => false),
    listBranches: vi.fn(async (): Promise<unknown[]> => []),
    subscribeMessages: vi.fn(async (key: string): Promise<unknown> => ({ key })),
    unsubscribeMessages: vi.fn(async () => undefined),
    describe: vi.fn(async (): Promise<unknown> => ({ session: null })),
    rewind: vi.fn(async (): Promise<unknown> => ({ editorText: "" })),
    forkAtMessage: vi.fn(async (): Promise<unknown> => ({ sessionKey: "agent:main:fork" })),
    switchBranch: vi.fn(async () => undefined),
    reset: vi.fn(async (): Promise<string> => "completed"),
  } satisfies Record<string, unknown>;
}

export type TestSessions = Record<keyof ReturnType<typeof sessionCapability>, Mock>;

export function createRunHost(
  client: GatewayBrowserClient | null,
  overrides: Partial<ChatPageHost> = {},
) {
  const sessions = sessionCapability();
  const fields = {
    client,
    connected: client !== null,
    connectionEpoch: 1,
    hello: gatewayHello(SESSION_METHODS),
    sessionKey: "agent:main:main",
    currentSessionId: undefined,
    assistantAgentId: "main",
    agentsList: null,
    agentsSelectedId: "main",
    chatLoading: false,
    chatModelCatalog: [],
    chatModelCatalogError: null,
    chatModelsLoading: false,
    modelAuthStatusRequestVersion: 0,
    chatHistoryPagination: { hasMore: false },
    chatBranches: [],
    selectedChatSessionArchived: false,
    sessionsResult: null,
    sessionsResultAgentId: null,
    sessionsArchivedFilter: "active",
    sessions,
    settings: { chatShowThinking: true, chatShowToolCalls: true, chatPersistCommentary: true },
    chatSubmissions: createChatSubmissions(),
    chatMessage: "",
    chatMentions: [],
    chatAttachments: [],
    chatQueue: [],
    chatSending: false,
    chatMessages: [],
    chatMessagesBySession: new Map(),
    chatToolMessages: [],
    chatRunId: null,
    chatStream: null,
    chatStreamStartedAt: null,
    chatStreamSegments: [],
    chatRunStartup: null,
    chatRunError: null,
    chatRunStatus: null,
    chatReasoning: null,
    chatVerboseLevel: null,
    chatDisplayedLeafEntryId: undefined,
    chatSessionApprovalQueue: [],
    chatReplyTarget: null,
    chatGoalDraftMode: null,
    chatComposerFallbackByScope: {},
    chatLocalInputHistoryBySession: {},
    chatStreamRenderFrame: null,
    chatHasAutoScrolled: false,
    chatFollowLocked: false,
    chatReadingHistory: false,
    chatNewMessagesBelow: false,
    chatLastScrollTop: 0,
    chatLastScrollHeight: 0,
    guardianNotices: [],
    knownAgentRunIds: new Set<string>(),
    waitingApprovalStatuses: new Map(),
    waitingApprovalResolvedIds: new Set<string>(),
    refreshSessionsAfterChat: new Map(),
    pendingSessionMessageReloadSessionKey: null,
    toolStreamById: new Map(),
    toolStreamOrder: [],
    activityEventSeqById: new Map(),
    toolStreamSyncTimer: null,
    renderLifecycle: { afterCommit: () => () => undefined },
    handleAbortChat: vi.fn(async () => undefined),
  };
  // SAFETY: a stand-in with the fields that the run engine and its reducers read.
  const host = Object.assign(createChatErrorState(), fields, overrides) as unknown as ChatPageHost;
  host.handleChatDraftChange = vi.fn((next: string) => {
    host.chatMessage = next;
  });
  return { host, sessions: sessions as unknown as TestSessions };
}

export function sourceMessage(seq: number, role = seq % 2 ? "user" : "assistant") {
  return {
    role,
    content: [{ type: "text", text: `Message ${seq}` }],
    timestamp: seq,
    __openclaw: { id: `source-${seq}`, seq },
  };
}

export function historyPage(seqs: number[], more: Record<string, unknown> = {}) {
  return {
    messages: seqs.map((seq) => sourceMessage(seq)),
    sessionId: "physical-session",
    ...more,
  };
}

export const historyTail = (seqs: number[], olderCursor: string, totalMessages: number) =>
  historyPage(seqs, { olderCursor, hasMore: true, totalMessages, nextOffset: seqs.length });

export const sequences = (messages: readonly unknown[]) =>
  messages.map((message) => (message as ReturnType<typeof sourceMessage>).__openclaw.seq);
