import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { listStoredChatOutboxes } from "@ui/lib/chat/outbox-store-projection.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import {
  createChatComposerHandlers,
  createChatComposerState,
  type ChatComposerState,
} from "./composer-state";
import {
  createLiveChat,
  message,
  runningRow,
  saved,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
} from "./live-events/testing/live-chat-fixture";
import {
  createChatSendEngine,
  createChatSendHandlers,
  type ChatNotificationsContext,
  type ChatSendEngine,
} from "./send-engine";
import { memoryStorage, SEND_METHODS } from "./send-engine/testing/chat-send-host";
import {
  createChatScrollState,
  createChatThreadModel,
  followChatTranscript,
  type ChatScrollState,
  type ChatThreadModel,
  type RenderChatItem,
} from "./thread-model";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  resetChatThreadState();
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

const HISTORY = ["chat.history", "chat.startup"];

const reply = (text: string) => message("assistant", text, { timestamp: Date.now() });
const stored = (role: string, text: string, seq: number, runId?: string) => ({
  ...saved(role, text, seq, runId),
  timestamp: Date.now(),
});

/** The gateway's side of one conversation: what it saved, and the row it reports. */
function createConversation() {
  const conversation = {
    messages: [stored("user", "Earlier", 1), stored("assistant", "Earlier reply", 2)] as unknown[],
    row: sessionRow({ status: "done" }),
    inFlight: undefined as { runId: string; text: string; startedAt: number } | undefined,
    history: () => ({
      messages: [...conversation.messages],
      sessionId: SESSION_ID,
      sessionInfo: conversation.row,
      ...(conversation.inFlight ? { inFlightRun: conversation.inFlight } : {}),
    }),
  };
  return conversation;
}

/** One pane with every part of this folder, joined as the chat page must join them. */
function openPane(conversation = createConversation(), client?: GatewayBrowserClient) {
  let composer!: ChatComposerState;
  let send!: ChatSendEngine;
  let thread!: ChatThreadModel;
  let scroll!: ChatScrollState;
  const scrollport = document.createElement("div");
  const scrollToEnd = vi.fn(() => true);
  const chat = createLiveChat({
    rows: [conversation.row],
    ...(client ? { snapshot: { client } } : {}),
    methods: SEND_METHODS,
    handlers: {
      "chat.history": conversation.history,
      "chat.send": ({ idempotencyKey }) => ({ runId: idempotencyKey, status: "started" }),
    },
    host: {
      chatSendingScopeKey: null,
      chatQueuedEdit: null,
      applySettings: vi.fn(),
      chatScrollElement: () => scrollport,
      chatScrollToEnd: scrollToEnd,
    },
    hooks: {
      beforeOutboxRecovery: () => composer.controller.persistence.persistChangedState(),
    },
    join({ host, engine, gateway, connectionBootstrap }) {
      // SAFETY: these only read the connection of the gateway and its snapshot here.
      const store = gateway as unknown as ApplicationGateway;
      Object.assign(
        host,
        createChatSendHandlers(host, { gateway: store } as unknown as ChatNotificationsContext),
        createChatComposerHandlers(host, store),
      );
      host.onChatSendDispatched = (client, runId) =>
        connectionBootstrap.prioritizeReconnect(client, { host, runId });
      composer = createChatComposerState(host);
      send = createChatSendEngine({
        state: host,
        canSend: () => !engine.participationBlocked(),
        participationBlocked: engine.participationBlocked,
        nativeConversation: () => true,
      });
      // The draft is stored per account, so the state needs its client before the restore.
      host.client = store.snapshot.client;
      composer.start();
      scroll = createChatScrollState(host);
      followChatTranscript({ host, run: engine });
      thread = createChatThreadModel({
        paneId: "pane",
        input: () => {
          const run = engine.run();
          const runActive = engine.stopTarget() !== null;
          return {
            sessionKey: host.sessionKey,
            runId: run.chatRunId ?? null,
            messages: run.chatMessages ?? [],
            toolMessages: run.chatToolMessages ?? [],
            streamSegments: run.chatStreamSegments ?? [],
            stream: engine.stream(),
            streamStartedAt: run.chatStreamStartedAt ?? null,
            queue: [...send.outbox.queue()],
            showToolCalls: true,
            persistCommentary: true,
            canResend: true,
            runActive,
            runWorking: runActive,
          };
        },
      });
    },
  });
  onTestFinished(() => chat.close());
  return Object.assign(chat, {
    conversation,
    composer,
    outbox: send.outbox,
    actions: send.actions,
    thread,
    scroll,
    scrollToEnd,
  });
}

type Pane = ReturnType<typeof openPane>;

const messagesOf = (item: RenderChatItem): unknown[] =>
  item.kind === "group" ? item.messages.map((entry) => entry.message) : [];

const partText = (part: { text?: string }) => part.text ?? "";

/** What a reader sees: one line per message, tool call and live reply. */
function lines({ thread }: Pane): string[] {
  return thread.items().flatMap((item) => {
    if (item.kind === "stream") {
      return [`live: ${thread.resolveLive(item).text}`];
    }
    return messagesOf(item).map((entry) => {
      const { role, content } = entry as { role: string; content: unknown };
      const parts = Array.isArray(content) ? (content as { type: string; name?: string }[]) : [];
      const tool = parts.find(({ type }) => type.toLowerCase().includes("tool"));
      if (tool) {
        return `tool: ${tool.name}`;
      }
      const text =
        typeof content === "string"
          ? content
          : (parts as { text?: string }[]).map(partText).join("");
      return `${role}: ${text}`;
    });
  });
}

const tool = (pane: Pane, runId: string, seq: number, data: Record<string, unknown>) =>
  pane.emit("agent", {
    runId,
    sessionKey: SESSION_KEY,
    seq,
    ts: Date.now(),
    stream: "tool",
    data: { toolCallId: "call", name: "exec", ...data },
  });

/** Saves a message and publishes it with the row that the gateway now reports. */
function publishRow(pane: Pane, row: Pane["conversation"]["row"], entry: unknown) {
  pane.conversation.row = row;
  pane.setRows([row]);
  pane.conversation.messages.push(entry);
  const { id, seq } = (entry as { __openclaw: { id: string; seq: number } }).__openclaw;
  pane.emit("session.message", {
    sessionKey: SESSION_KEY,
    agentId: "main",
    sessionId: SESSION_ID,
    message: entry,
    messageId: id,
    messageSeq: seq,
    hasActiveRun: row.hasActiveRun,
    activeRunIds: row.activeRunIds,
    session: row,
  });
}

/** Writes and sends a prompt; resolves to the run that answers it. */
async function sendPrompt(pane: Pane, text: string) {
  await vi.waitFor(() => expect(pane.engine.load().phase).toBe("committed"));
  await vi.waitFor(() => expect(pane.composer.restored()).toBe(true));
  pane.request.mockClear();
  pane.composer.setDraft(text);
  await pane.actions.submit();
  await vi.waitFor(() => expect(pane.calls("chat.send")).toHaveLength(1));
  const params = pane.calls("chat.send")[0]![1] as Record<string, unknown>;
  expect(params).toMatchObject({ sessionKey: SESSION_KEY, message: text });
  const runId = String(params["idempotencyKey"]);
  await vi.waitFor(() => expect(pane.engine.run().chatRunId).toBe(runId));
  return runId;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

it("carries one turn from the draft to the saved transcript", async () => {
  const pane = openPane();
  const runId = await sendPrompt(pane, "List the files");
  const before = ["user: Earlier", "assistant: Earlier reply"];
  const prompt = "user: List the files";

  // Sent: the composer is free again and the prompt is on screen once.
  expect(pane.composer.draft()).toBe("");
  expect(pane.outbox.display().rows).toEqual([]);
  expect(lines(pane).slice(0, 3)).toEqual([...before, prompt]);
  expect(pane.engine.stopTarget()).toMatchObject({ runId });

  publishRow(pane, runningRow(runId, { updatedAt: 2 }), stored("user", "List the files", 3, runId));
  pane.chat(runId, "delta", { message: reply("Let me look.") });
  await vi.waitFor(() => expect(pane.engine.stream()).toBe("Let me look."));
  expect(lines(pane)).toEqual([...before, prompt, "live: Let me look."]);

  // The tool call splits the reply; its result reaches only the views of that call.
  const call = TestBed.runInInjectionContext(() => pane.engine.toolMessage(runId, "call"));
  tool(pane, runId, 1, { phase: "start", args: { command: "ls" } });
  await vi.waitFor(() => expect(lines(pane)).toContain("tool: exec"));
  tool(pane, runId, 2, { phase: "result", result: "README.md" });
  await vi.waitFor(() => expect(JSON.stringify(call())).toContain("README.md"));
  pane.chat(runId, "delta", { message: reply("Let me look.There is one file.") });
  await vi.waitFor(() => expect(lines(pane).at(-1)).toMatch(/^live: .*There is one file\.$/));
  expect(lines(pane).filter((line) => line === prompt)).toHaveLength(1);
  expect(lines(pane).filter((line) => line === "tool: exec")).toHaveLength(1);

  pane.chat(runId, "final", { message: reply("There is one file.") });
  expect(pane.engine.stream()).toBeNull();
  expect(pane.engine.stopTarget()).toBeNull();
  expect(pane.outbox.queue()).toEqual([]);
  expect(lines(pane).at(-1)).toBe("assistant: There is one file.");
  pane.scrollToEnd.mockClear();
  await vi.waitFor(() => expect(pane.scrollToEnd).toHaveBeenCalled());
  expect(pane.scroll.newMessagesBelow()).toBe(false);
  expect(pane.thread.live()).toBeUndefined();

  // The gateway saves the turn and reports the session idle; nothing may be shown twice.
  publishRow(
    pane,
    sessionRow({ updatedAt: 3, lastRunId: runId, status: "done" }),
    stored("assistant", "There is one file.", 4, runId),
  );
  await pane.engine.refresh();
  await settle();
  expect(pane.engine.load().phase).toBe("committed");
  expect(lines(pane).filter((line) => !line.startsWith("tool:"))).toEqual([
    ...before,
    prompt,
    "assistant: There is one file.",
  ]);
  expect(pane.calls("chat.send")).toHaveLength(1);
  expect(listStoredChatOutboxes(pane.host).flatMap(({ queue }) => queue)).toEqual([]);
  expect(pane.engine.errors()).toMatchObject({ lastError: null, chatError: null });
});

it("continues the turn after the connection was lost in the middle of it", async () => {
  const pane = openPane();
  const runId = await sendPrompt(pane, "Count to three");
  publishRow(pane, runningRow(runId, { updatedAt: 2 }), stored("user", "Count to three", 3, runId));
  pane.chat(runId, "delta", { message: reply("One") });
  await vi.waitFor(() => expect(pane.engine.stream()).toBe("One"));

  pane.disconnect();
  pane.composer.setDraft("And then to five");
  await pane.actions.submit();
  expect(pane.outbox.queue().map(({ text }) => text)).toEqual(["And then to five"]);
  expect(pane.composer.draft()).toBe("");

  pane.conversation.inFlight = { runId, text: "One, two", startedAt: 1 };
  pane.reconnect();
  await vi.waitFor(() => expect(pane.engine.stream()).toBe("One, two"));
  expect(lines(pane).filter((line) => line === "user: Count to three")).toHaveLength(1);
  expect(pane.engine.stopTarget()).toMatchObject({ runId });

  // The prompt written offline waits for this reply, is sent once, and starts the next turn.
  expect(pane.calls("chat.send")).toHaveLength(1);
  pane.conversation.inFlight = undefined;
  pane.chat(runId, "final", { message: reply("One, two, three") });
  publishRow(
    pane,
    sessionRow({ updatedAt: 3, lastRunId: runId, status: "done" }),
    stored("assistant", "One, two, three", 4, runId),
  );
  await vi.waitFor(() => expect(pane.calls("chat.send")).toHaveLength(2));
  const next = pane.calls("chat.send")[1]![1] as Record<string, unknown>;
  expect(next).toMatchObject({ message: "And then to five" });
  expect(next["idempotencyKey"]).not.toBe(runId);
  await vi.waitFor(() => expect(pane.engine.run().chatRunId).toBe(next["idempotencyKey"]));
  expect(lines(pane).filter((line) => line === "user: And then to five")).toHaveLength(1);
});

it("keeps the draft and holds on to nothing when the pane closes during a turn", async () => {
  const pane = openPane();
  const runId = await sendPrompt(pane, "Long task");
  tool(pane, runId, 1, { phase: "start", args: { command: "sleep" } });
  pane.composer.setDraft("Next thing");
  pane.request.mockClear();
  pane.close();
  expect(pane.gateway.eventListeners.size).toBe(1);
  pane.chat(runId, "final", { message: reply("Late") });
  await settle();
  expect(pane.host.toolStreamSyncTimer).toBeNull();
  expect(pane.host.chatSessionMessageSubscription ?? null).toBeNull();
  expect(JSON.stringify(pane.host.chatMessages)).not.toContain("Late");
  expect(pane.calls(...HISTORY, "chat.send")).toEqual([]);

  TestBed.resetTestingModule();
  const { composer } = openPane(pane.conversation, pane.client);
  await vi.waitFor(() => expect(composer.draft()).toBe("Next thing"));
});
