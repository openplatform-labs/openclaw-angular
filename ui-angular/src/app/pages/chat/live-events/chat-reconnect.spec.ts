import { getAcceptedChatHistorySession } from "@ui/pages/chat/chat-history-state.ts";
import { removeQueuedMessage } from "@ui/pages/chat/chat-queue.ts";
import { handleSendChat } from "@ui/pages/chat/chat-send-submit.ts";
import {
  observeChatMediaResource,
  observeChatMediaResourceSubscriber,
} from "@ui/pages/chat/components/chat-message-media.ts";
import { handleAbortChat } from "@ui/pages/chat/run-lifecycle.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { SESSION_METHODS } from "../run-engine/testing/chat-run-host";
import {
  createLiveChat,
  message,
  runningRow,
  saved,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
} from "./testing/live-chat-fixture";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type LiveChat = ReturnType<typeof createLiveChat>;

const HISTORY = ["chat.history", "chat.startup"];
const question = saved("user", "Question", 1);

const inFlight = (text: string) => ({
  messages: [question],
  sessionId: SESSION_ID,
  sessionInfo: runningRow("run"),
  inFlightRun: { runId: "run", text, startedAt: 1 },
});

const finished = {
  messages: [question, { ...saved("assistant", "Hello world", 2, "run"), stopReason: "stop" }],
  sessionId: SESSION_ID,
  sessionInfo: sessionRow({ updatedAt: 2, lastRunId: "run", status: "done" }),
};

const texts = ({ engine }: LiveChat) =>
  (engine.nonText().chatMessages ?? []).map(
    (entry) => (entry as ReturnType<typeof message>).content[0]?.text,
  );

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

/** A pane in the middle of a streamed reply. */
async function streaming(init: Parameters<typeof createLiveChat>[0] = {}) {
  const chat = createLiveChat({
    rows: [runningRow("run")],
    ...init,
    handlers: { "chat.history": () => inFlight(""), ...init.handlers },
  });
  await vi.waitFor(() => expect(chat.engine.run().chatRunId).toBe("run"));
  chat.chat("run", "delta", { message: message("assistant", "Hel") });
  await vi.waitFor(() => expect(chat.engine.stream()).toBe("Hel"));
  chat.request.mockClear();
  return chat;
}

async function loseConnectionWhileSending() {
  const lost = Promise.withResolvers<unknown>();
  const chat = createLiveChat({ handlers: { "chat.send": () => lost.promise } });
  await vi.waitFor(() => expect(getAcceptedChatHistorySession(chat.host)).toBeDefined());
  chat.host.chatMessage = "Next question";
  const sending = handleSendChat(chat.host);
  await vi.waitFor(() => expect(chat.calls("chat.send")).toHaveLength(1));
  chat.disconnect();
  lost.reject(new Error("gateway closed (1006): network lost"));
  return { chat, sending };
}

it("continues the same reply after the connection comes back", async () => {
  const chat = await streaming();
  const epoch = chat.host.connectionEpoch;
  chat.disconnect();
  expect(chat.host.connectionEpoch).toBeGreaterThan(epoch);
  expect(chat.engine.run().chatRunId).toBe("run");
  expect(chat.host.connected).toBe(false);
  expect(chat.host.chatSessionMessageSubscription).toBeNull();

  chat.handlers["chat.history"] = () => inFlight("Hello wor");
  chat.reconnect();
  await vi.waitFor(() => expect(chat.engine.stream()).toBe("Hello wor"));
  expect(chat.calls("sessions.messages.subscribe").at(-1)?.[1]).toMatchObject({
    key: SESSION_KEY,
  });
  chat.chat("run", "delta", { message: message("assistant", "Hello world") });
  await vi.waitFor(() => expect(chat.engine.stream()).toBe("Hello world"));
  chat.chat("run", "final", { message: message("assistant", "Hello world") });
  expect(chat.engine.stream()).toBeNull();
  expect(chat.engine.run().chatRunId).toBeNull();
  expect(texts(chat)).toEqual(["Question", "Hello world"]);
});

it("shows the saved reply of a run that finished while offline", async () => {
  const chat = await streaming();
  chat.disconnect();
  chat.setRows([finished.sessionInfo]);
  chat.handlers["chat.history"] = () => finished;
  chat.reconnect();
  await vi.waitFor(() => expect(texts(chat)).toEqual(["Question", "Hello world"]));
  await vi.waitFor(() => expect(chat.engine.run().chatRunId).toBeNull());
  expect(chat.engine.stream()).toBeNull();
  expect(chat.engine.stopTarget()).toBeNull();
});

it("drops what the previous connection still answers", async () => {
  const late = Promise.withResolvers<unknown>();
  const chat = await streaming();
  chat.handlers["chat.history"] = () => late.promise;
  const read = chat.engine.loadHistory();
  await vi.waitFor(() => expect(chat.calls(...HISTORY)).toHaveLength(1));
  chat.disconnect();
  chat.setRows([finished.sessionInfo]);
  chat.handlers["chat.history"] = () => finished;
  chat.reconnect();
  await vi.waitFor(() => expect(texts(chat)).toEqual(["Question", "Hello world"]));
  late.resolve({ messages: [saved("user", "Stale", 9)], sessionId: SESSION_ID });
  await read;
  await settle();
  expect(texts(chat)).toEqual(["Question", "Hello world"]);
});

it("forgets the run when another account connects", async () => {
  const onConnectionChanged = vi.fn();
  const onClientChanged = vi.fn();
  const chat = await streaming({ hooks: { onConnectionChanged, onClientChanged } });
  chat.handlers["chat.history"] = () => ({ messages: [], sessionId: "session-2" });
  chat.setRows([sessionRow({ sessionId: "session-2" })]);
  const client = chat.createClient("another-account");
  const target = chat.engine.stopTarget()!;
  chat.reconnect({ client });
  expect(chat.engine.run().chatRunId).toBeNull();
  expect(chat.engine.stream()).toBeNull();
  expect(onConnectionChanged).toHaveBeenLastCalledWith(
    expect.objectContaining({ clientReplaced: true }),
  );
  expect(onClientChanged).toHaveBeenLastCalledWith(client);
  await chat.engine.stop(target);
  expect(chat.host.handleAbortChat).not.toHaveBeenCalled();
});

it("sends a Stop that was pressed offline once, for that run only", async () => {
  const chat = await streaming();
  chat.host.handleAbortChat = (options) => handleAbortChat(chat.host, options);
  chat.disconnect();
  await chat.engine.stop(chat.engine.stopTarget()!);
  expect(chat.host.pendingAbort).toMatchObject({ runId: "run" });
  expect(chat.calls("chat.abort", "sessions.abort")).toHaveLength(0);
  chat.reconnect();
  await vi.waitFor(() => expect(chat.calls("chat.abort", "sessions.abort")).toHaveLength(1));
  expect(chat.calls("chat.abort")[0]?.[1]).toMatchObject({
    sessionKey: SESSION_KEY,
    runId: "run",
  });
  chat.disconnect();
  chat.reconnect();
  await settle();
  expect(chat.calls("chat.abort", "sessions.abort")).toHaveLength(1);
});

it("does not replay a Stop on another account", async () => {
  const chat = await streaming();
  chat.host.handleAbortChat = (options) => handleAbortChat(chat.host, options);
  chat.disconnect();
  await chat.engine.stop(chat.engine.stopTarget()!);
  expect(chat.host.pendingAbort).not.toBeNull();
  chat.reconnect({ client: chat.createClient() });
  expect(chat.host.pendingAbort).toBeNull();
  await settle();
  expect(chat.calls("chat.abort", "sessions.abort")).toHaveLength(0);
});

it("restores the reply before it lets background reads go on", async () => {
  const chat = await streaming();
  chat.disconnect();
  const answer = Promise.withResolvers<unknown>();
  chat.handlers["chat.history"] = () => answer.promise;
  chat.reconnect();
  const background = vi.fn(async () => undefined);
  void chat.connectionBootstrap.run("background", background, { background: true });
  await settle();
  expect(background).not.toHaveBeenCalled();
  chat.setRows([finished.sessionInfo]);
  answer.resolve(finished);
  await vi.waitFor(() => expect(background).toHaveBeenCalledOnce());
  expect(texts(chat)).toEqual(["Question", "Hello world"]);
});

it("stops holding background reads when the message they waited for is removed", async () => {
  const { chat, sending } = await loseConnectionWhileSending();
  await sending;
  chat.handlers["chat.send"] = () => new Promise(() => undefined);
  chat.reconnect();
  const background = vi.fn(async () => undefined);
  void chat.connectionBootstrap.run("background", background, { background: true });
  await vi.waitFor(() => expect(chat.calls("chat.send")).toHaveLength(2));
  await settle();
  expect(background).not.toHaveBeenCalled();
  removeQueuedMessage(chat.host, chat.host.chatQueue[0]!.id);
  await vi.waitFor(() => expect(background).toHaveBeenCalledOnce());
});

it("sends a message again under the same id when its answer was lost", async () => {
  const { chat, sending } = await loseConnectionWhileSending();
  await sending;
  expect(chat.host.chatQueue[0]?.sendState).toBe("waiting-reconnect");
  expect(chat.host.reconnectResumeSessionId).toBe(SESSION_ID);

  chat.handlers["chat.send"] = ({ idempotencyKey }) => ({
    runId: idempotencyKey,
    status: "started",
  });
  chat.reconnect();
  await vi.waitFor(() => expect(chat.calls("chat.send")).toHaveLength(2));
  const [first, second] = chat.calls("chat.send").map(([, params]) => params);
  expect(second).toMatchObject({
    idempotencyKey: (first as { idempotencyKey: string }).idempotencyKey,
    message: "Next question",
  });
});

it("does not keep a participation limit of the previous connection", async () => {
  const chat = createLiveChat({
    rows: [sessionRow({ sharingRole: "viewer", visibility: "read-only" })],
  });
  await vi.waitFor(() => expect(chat.engine.participationBlocked()).toBe(true));
  chat.host.sessionsResult = null;
  chat.host.sessionsLoading = true;
  expect(chat.engine.participationBlocked()).toBe(true);
  chat.host.connectionEpoch += 1;
  expect(chat.engine.participationBlocked()).toBe(false);
});

it("drops cached private state when the reader may no longer read their own data", async () => {
  const onConnectionChanged = vi.fn();
  const chat = await streaming({ hooks: { onConnectionChanged } });
  chat.disconnect();
  chat.reconnect({ hello: gatewayHello(SESSION_METHODS, ["operator.approvals"]) });
  expect(onConnectionChanged).toHaveBeenLastCalledWith({
    clientReplaced: false,
    readerChanged: true,
  });
});

it("knows which panels and embeds the connection allows", () => {
  const chat = createLiveChat({ methods: ["browser.request", "terminal.open"] });
  const { host, config } = chat;
  expect(host).toMatchObject({
    browserPanelAvailable: true,
    browserPanelUnavailableReason: null,
    terminalAvailable: false,
    embedSandboxMode: "scripts",
  });
  config.publish({
    terminalEnabled: true,
    embedSandboxMode: "strict",
    allowExternalEmbedUrls: true,
    automaticallyFetchFavicons: true,
  });
  expect(host).toMatchObject({
    terminalAvailable: true,
    embedSandboxMode: "strict",
    allowExternalEmbedUrls: true,
    automaticallyFetchFavicons: true,
  });
  chat.disconnect();
  expect(host).toMatchObject({
    browserPanelAvailable: false,
    browserPanelUnavailableReason: "disconnected",
  });
  chat.reconnect({
    canvasPluginSurfaceUrl: "https://canvas.test",
    hello: gatewayHello([...SESSION_METHODS, "browser.request"], ["operator.read"]),
  });
  expect(host).toMatchObject({
    canvasPluginSurfaceUrl: "https://canvas.test",
    browserPanelAvailable: false,
    browserPanelUnavailableReason: "permission",
    terminalAvailable: false,
  });
});

it("tries older messages again after the connection came back", async () => {
  const page = { ...finished, olderCursor: "older", hasMore: true, totalMessages: 9 };
  const chat = createLiveChat({
    rows: [finished.sessionInfo],
    handlers: {
      "chat.history": ({ cursor }) => {
        if (cursor) {
          throw new Error("unreadable");
        }
        return page;
      },
    },
  });
  await vi.waitFor(() => expect(chat.engine.older.hasOlder()).toBe(true));
  await chat.engine.older.load();
  expect(chat.engine.older.error()?.message).toContain("unreadable");
  chat.disconnect();
  expect(chat.engine.older.error()).toBeNull();
  expect(chat.engine.older.autoLoadBlocked()).toBe(false);
});

it("leaves nothing behind when the pane closes", async () => {
  const chat = await streaming();
  const { host } = chat;
  const before = chat.gateway.eventListeners.size;
  const mediaReady = vi.fn();
  const media = observeChatMediaResource("managed-image", "media", mediaReady);
  observeChatMediaResourceSubscriber(host, mediaReady);
  chat.chat("run", "delta", { message: message("assistant", "Hell") });
  chat.close();
  expect(chat.gateway.eventListeners.size).toBeLessThan(before);
  for (const { listeners } of [chat.config, chat.identity, chat.agents]) {
    expect(listeners.size).toBe(0);
  }
  expect(media.subscribers.size).toBe(0);
  const messages = host.chatMessages;
  chat.request.mockClear();
  chat.chat("run", "final", { message: message("assistant", "Hello") });
  chat.disconnect();
  chat.reconnect();
  await settle();
  expect(host.chatMessages).toBe(messages);
  expect(chat.calls(...HISTORY, "sessions.messages.subscribe")).toHaveLength(0);
});
