import type { AgentsListResult, GatewaySessionRow } from "@ui/api/types.ts";
import {
  cacheChatSessionSnapshot,
  readChatSessionSnapshot,
} from "@ui/pages/chat/session-message-cache.ts";
import { publishSnapshotInvalidation } from "@ui/pages/chat/session-snapshot-invalidation-events.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  type LiveHandlers,
} from "./testing/live-chat-fixture";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type LiveChat = ReturnType<typeof createLiveChat>;

const HISTORY = ["chat.history", "chat.startup"];

const transcript = ({ engine }: LiveChat) =>
  (engine.nonText().chatMessages ?? []).map((entry) => {
    const { role, content } = entry as { role: string; content: string | { text?: string }[] };
    const text = typeof content === "string" ? content : content.map((part) => part.text).join("");
    return `${role}: ${text}`;
  });

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

const committed = (chat: LiveChat) =>
  vi.waitFor(() => expect(chat.engine.load().phase).toBe("committed"));

/** A pane that shows a prompt and the run answering it. */
async function startRun(
  init: Parameters<typeof createLiveChat>[0] = {},
  history: LiveHandlers["chat.history"] = () => ({
    messages: [saved("user", "Question", 1)],
    sessionId: SESSION_ID,
    sessionInfo: runningRow("run"),
    inFlightRun: { runId: "run", text: "", startedAt: 1 },
  }),
) {
  const chat = createLiveChat({
    rows: [runningRow("run")],
    ...init,
    handlers: { "chat.history": history, ...init.handlers },
  });
  await committed(chat);
  await vi.waitFor(() => expect(chat.engine.run().chatRunId).toBe("run"));
  chat.request.mockClear();
  return chat;
}

describe("a run", () => {
  it("streams text and commits the final reply", async () => {
    const chat = await startRun();
    expect(chat.engine.stopTarget()).toMatchObject({ runId: "run", sessionId: SESSION_ID });
    chat.chat("run", "delta", { message: message("assistant", "Hel") });
    await vi.waitFor(() => expect(chat.engine.stream()).toBe("Hel"));
    chat.chat("run", "delta", { message: message("assistant", "Hello") });
    await vi.waitFor(() => expect(chat.engine.stream()).toBe("Hello"));
    chat.chat("run", "final", { message: message("assistant", "Hello there") });
    expect(chat.engine.stream()).toBeNull();
    expect(chat.engine.stopTarget()).toBeNull();
    expect(transcript(chat)).toEqual(["user: Question", "assistant: Hello there"]);
  });

  it("keeps the partial reply of a stopped run", async () => {
    const chat = await startRun();
    chat.chat("run", "delta", { message: message("assistant", "Partial") });
    await vi.waitFor(() => expect(chat.engine.stream()).toBe("Partial"));
    chat.chat("run", "aborted", { stopReason: "user" });
    expect(chat.host.chatRunId).toBeNull();
    expect(transcript(chat)).toContain("assistant: Partial");
  });

  it("shows why a run failed", async () => {
    const chat = await startRun();
    chat.chat("run", "error", { errorMessage: "The model is overloaded" });
    expect(chat.host.chatRunId).toBeNull();
    expect(JSON.stringify(chat.engine.run().chatRunError)).toContain("overloaded");
  });

  it("shows tool calls and ignores other sessions", async () => {
    const chat = await startRun();
    const tool = (sessionKey: string, toolCallId: string) =>
      chat.emit("agent", {
        runId: "run",
        sessionKey,
        seq: 1,
        ts: 1,
        stream: "tool",
        data: { toolCallId, name: "exec", phase: "start", args: { command: "ls" } },
      });
    tool("agent:main:other", "foreign");
    tool(SESSION_KEY, "call");
    chat.emit("chat", {
      sessionKey: "agent:main:other",
      runId: "other",
      state: "delta",
      message: message("assistant", "Foreign"),
    });
    await vi.waitFor(() => expect(chat.engine.run().chatToolMessages).toHaveLength(1));
    expect(JSON.stringify(chat.engine.run().chatToolMessages)).not.toContain("foreign");
    expect(chat.engine.stream() ?? "").not.toContain("Foreign");
  });

  it("queues an approval that the run waits for", async () => {
    const chat = await startRun();
    chat.emit("session.approval", {
      phase: "pending",
      sessionKey: SESSION_KEY,
      updatedAtMs: Date.now(),
      approval: {
        id: "approval",
        urlPath: "/approve/approval",
        status: "pending",
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + 60_000,
        presentation: {
          kind: "exec",
          commandText: "rm build",
          allowedDecisions: ["allow-once", "deny"],
        },
      },
    });
    expect(chat.host.chatSessionApprovalQueue).toHaveLength(1);
  });

  it("shows a compaction while it runs", async () => {
    const chat = await startRun();
    const operation = (phase: string) =>
      chat.emit("session.operation", {
        sessionKey: SESSION_KEY,
        operation: "compact",
        operationId: "compact",
        phase,
        completed: false,
      });
    operation("start");
    expect(chat.host.compactionStatus).toMatchObject({ phase: "active", runId: "compact" });
    operation("end");
    expect(chat.host.compactionStatus).toBeNull();
  });

  it("applies events in order while the event code still loads", async () => {
    vi.resetModules();
    const fresh = await import("./testing/live-chat-fixture");
    const chat = fresh.createLiveChat({ rows: [runningRow("run")] });
    chat.host.chatRunId = "run";
    chat.chat("run", "delta", { message: message("assistant", "Hel") });
    chat.chat("run", "delta", { message: message("assistant", "Hello") });
    chat.chat("run", "final", { message: message("assistant", "Hello") });
    expect([chat.host.chatRunId, chat.host.chatStream]).toEqual(["run", null]);
    await vi.waitFor(() => expect(chat.host.chatRunId).toBeNull());
    expect(transcript(chat)).toEqual(["assistant: Hello"]);
  });

  it("drops events that still waited for the event code when the pane closed", async () => {
    vi.resetModules();
    const fresh = await import("./testing/live-chat-fixture");
    const chat = fresh.createLiveChat({ rows: [runningRow("run")] });
    chat.host.chatRunId = "run";
    chat.chat("run", "delta", { message: message("assistant", "Late") });
    chat.close();
    await vi.dynamicImportSettled();
    await settle();
    expect(chat.host.chatStream).toBeNull();
  });

  it("passes catalog sessions to the pane only", async () => {
    const onEvent = vi.fn();
    const chat = createLiveChat({
      sessionKey: "catalog:codex:host:thread",
      hooks: { onEvent, loadCatalog: async () => undefined },
    });
    chat.chat("run", "delta", { message: message("assistant", "Hello") });
    await vi.dynamicImportSettled();
    expect(onEvent).toHaveBeenCalledOnce();
    expect(chat.host.chatStream).toBeNull();
    expect(chat.calls(...HISTORY)).toHaveLength(0);
  });
});

describe("history after a final event", () => {
  const readsAfter = async (finals: (chat: LiveChat) => void) => {
    const chat = await startRun();
    finals(chat);
    await vi.dynamicImportSettled();
    await settle();
    return { chat, reads: chat.calls(...HISTORY).length };
  };

  const notice = {
    role: "assistant",
    content: [
      { type: "text", text: "Status", openclawStatusNotice: true },
      { type: "thinking", thinking: "Pending" },
    ],
  };

  it("is not read again when the event brought the reply", async () => {
    const { chat, reads } = await readsAfter(({ chat: emit }) =>
      emit("run", "final", { message: message("assistant", "Done") }),
    );
    expect(reads).toBe(0);
    expect(transcript(chat)).toEqual(["user: Question", "assistant: Done"]);
  });

  it("is not read again when the event brought a notice that is already saved", async () => {
    const { reads } = await readsAfter(({ chat: emit }) =>
      emit("run", "final", {
        message: { ...notice, __openclaw: { id: "entry-2", runId: "run", seq: 2 } },
      }),
    );
    expect(reads).toBe(0);
  });

  it.each([
    ["no message", undefined],
    ["an empty message", message("assistant", "   ")],
    ["only a notice without a saved id", notice],
  ])("is read once per run when the event brought %s", async (_name, reply) => {
    const { reads } = await readsAfter(({ chat: emit }) => {
      emit("run", "final", { message: reply });
      emit("run", "final", { message: reply });
    });
    expect(reads).toBe(1);
  });

  it("recovers the saved reply that the event left out", async () => {
    const chat = await startRun();
    chat.handlers["chat.history"] = () => ({
      messages: [saved("user", "Question", 1), saved("assistant", "Saved reply", 2, "run")],
      sessionId: SESSION_ID,
      sessionInfo: sessionRow({ lastRunId: "run", status: "done", updatedAt: 2 }),
    });
    chat.chat("run", "final");
    await vi.waitFor(() =>
      expect(transcript(chat)).toEqual(["user: Question", "assistant: Saved reply"]),
    );
    expect(chat.host.chatRunId).toBeNull();
  });

  it("is read again when another message was saved during the run", async () => {
    const chat = await startRun();
    chat.emit("session.message", {
      sessionKey: SESSION_KEY,
      agentId: "main",
      sessionId: SESSION_ID,
      messageId: "entry-2",
      messageSeq: 2,
      message: saved("assistant", "Interim", 2, "run"),
      hasActiveRun: true,
      activeRunIds: ["run"],
      session: runningRow("run", { updatedAt: 2 }),
    });
    expect(chat.host.pendingSessionMessageReloadSessionKey).toBe(SESSION_KEY);
    expect(chat.calls(...HISTORY)).toHaveLength(0);
    chat.chat("run", "final", { message: message("assistant", "Done") });
    await vi.waitFor(() => expect(chat.calls(...HISTORY)).toHaveLength(1));
    expect(chat.host.pendingSessionMessageReloadSessionKey).toBeNull();
  });
});

describe("the session row", () => {
  it("follows the row and tells the pane about it", async () => {
    const onSelectedSession = vi.fn();
    const chat = createLiveChat({ hooks: { onSelectedSession } });
    await committed(chat);
    await vi.waitFor(() => expect(chat.live.observedSession()).toMatchObject({ updatedAt: 1 }));
    chat.emit("sessions.changed", {
      sessionKey: SESSION_KEY,
      sessionId: SESSION_ID,
      agentId: "main",
      reason: "patch",
      session: sessionRow({ updatedAt: 2, archived: true }),
    });
    expect(chat.live.observedSession()).toMatchObject({ updatedAt: 2, archived: true });
    expect(chat.host.selectedChatSessionArchived).toBe(true);
    expect(onSelectedSession).toHaveBeenLastCalledWith(expect.objectContaining({ archived: true }));
  });

  it("appends a message that another client sent", async () => {
    const history = {
      messages: [saved("user", "Question", 1), saved("assistant", "Answer", 2)],
      sessionId: SESSION_ID,
      sessionInfo: sessionRow(),
    };
    const onSessionMessage = vi.fn();
    const chat = createLiveChat({
      handlers: { "chat.history": () => history },
      hooks: { onSessionMessage },
    });
    await committed(chat);
    const next = saved("user", "From my phone", 3);
    history.messages.push(next);
    chat.emit("session.message", {
      sessionKey: SESSION_KEY,
      agentId: "main",
      sessionId: SESSION_ID,
      messageId: "entry-3",
      messageSeq: 3,
      message: next,
      session: sessionRow({ updatedAt: 2 }),
    });
    await vi.waitFor(() => expect(transcript(chat).at(-1)).toBe("user: From my phone"));
    expect(transcript(chat)).toHaveLength(3);
    expect(onSessionMessage).toHaveBeenCalledOnce();
  });

  it("settles a run whose final event was missed", async () => {
    const chat = await startRun();
    chat.chat("run", "delta", { message: message("assistant", "Working") });
    await vi.waitFor(() => expect(chat.engine.stream()).toBe("Working"));
    const idle = sessionRow({ updatedAt: 2, lastRunId: "run", status: "done" });
    chat.handlers["chat.history"] = () => ({
      messages: [saved("user", "Question", 1), saved("assistant", "Finished", 2, "run")],
      sessionId: SESSION_ID,
      sessionInfo: idle,
    });
    chat.emit("sessions.changed", {
      sessionKey: SESSION_KEY,
      sessionId: SESSION_ID,
      agentId: "main",
      reason: "lifecycle",
      hasActiveRun: false,
      activeRunIds: [],
      session: idle,
    });
    await vi.waitFor(() => expect(transcript(chat).at(-1)).toBe("assistant: Finished"));
    expect(chat.host.chatRunId).toBeNull();
    expect(chat.engine.stream()).toBeNull();
    expect(chat.engine.stopTarget()).toBeNull();
  });

  it("reads the transcript of a replaced session instead of appending to the old one", async () => {
    const retireSessionActions = vi.fn();
    const chat = createLiveChat({
      handlers: {
        "chat.history": () => ({
          messages: [saved("assistant", "Old transcript", 1)],
          sessionId: SESSION_ID,
          sessionInfo: sessionRow(),
        }),
      },
      hooks: { retireSessionActions },
    });
    await committed(chat);
    await vi.waitFor(() => expect(chat.live.observedSession()).not.toBeNull());
    chat.host.chatRunId = "failed";
    chat.chat("failed", "error", { errorMessage: "Overloaded" });
    await vi.waitFor(() => expect(chat.engine.run().chatRunError).not.toBeNull());
    vi.useFakeTimers();
    const successor = sessionRow({ sessionId: "session-2", updatedAt: 2 });
    const response = Promise.withResolvers<unknown>();
    chat.handlers["chat.history"] = () => response.promise;
    chat.setRows([successor]);
    chat.emit("session.message", {
      sessionKey: SESSION_KEY,
      agentId: "main",
      sessionId: "session-2",
      messageId: "entry-1",
      messageSeq: 1,
      message: saved("user", "New session", 1),
      session: successor,
    });
    // The list only accepts another session under a known key once it has read it itself.
    expect(chat.live.observedSession()?.sessionId).toBe(SESSION_ID);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(chat.live.observedSession()?.sessionId).toBe("session-2");
    expect(transcript(chat)).toEqual(["assistant: Old transcript"]);
    expect(retireSessionActions).toHaveBeenCalled();
    response.resolve({
      messages: [saved("user", "New session", 1)],
      sessionId: "session-2",
      sessionInfo: successor,
    });
    await vi.waitFor(() => expect(transcript(chat)).toEqual(["user: New session"]));
    expect(chat.host.currentSessionId).toBe("session-2");
    expect(chat.engine.run().chatRunError).toBeNull();
  });

  it.each(["reset", "compact", "rewind", "branch-switch"])(
    "reads the transcript again after a %s elsewhere",
    async (reason) => {
      const history = {
        messages: [saved("user", "Before", 1)],
        sessionId: SESSION_ID,
        sessionInfo: sessionRow(),
      };
      const chat = createLiveChat({ handlers: { "chat.history": () => history } });
      await committed(chat);
      expect(transcript(chat)).toEqual(["user: Before"]);
      history.messages = [saved("user", "After", 2)];
      chat.emit("sessions.changed", {
        sessionKey: SESSION_KEY,
        sessionId: SESSION_ID,
        agentId: "main",
        reason,
        session: sessionRow({ updatedAt: 2 }),
      });
      await vi.waitFor(() => expect(transcript(chat)).toEqual(["user: After"]));
    },
  );

  it.each([true, false])("lists changed branches when the pane is visible: %s", async (visible) => {
    const history = {
      messages: [saved("user", "Before", 1)],
      sessionId: SESSION_ID,
      sessionInfo: sessionRow(),
    };
    const chat = createLiveChat({
      handlers: { "chat.history": () => history },
      snapshot: {
        hello: gatewayHello([...SESSION_METHODS, "chat.history", "sessions.branches.list"]),
      },
    });
    await committed(chat);
    await chat.engine.loadBranches();
    chat.request.mockClear();
    Object.assign(chat.pane, { presented: visible, foreground: visible });
    chat.live.syncForeground();
    history.messages = [saved("user", "After", 2)];
    chat.emit("sessions.changed", {
      sessionKey: SESSION_KEY,
      sessionId: SESSION_ID,
      agentId: "main",
      reason: "rewind",
      session: sessionRow({ updatedAt: 2 }),
    });
    await vi.waitFor(() => expect(transcript(chat)).toEqual(["user: After"]));
    await settle();
    expect(chat.calls("sessions.branches.list").length > 0).toBe(visible);
  });

  it("reports the parent of a session and follows its changes", async () => {
    const parent = sessionRow({ key: "agent:main:parent", sessionId: "parent", label: "Plan" });
    const child = sessionRow({ parentSessionKey: parent.key, spawnedBy: parent.key });
    const chat = createLiveChat({
      rows: [child, parent],
      handlers: {
        "chat.history": () => ({ messages: [], sessionId: SESSION_ID, sessionInfo: child }),
      },
    });
    await committed(chat);
    await vi.waitFor(() =>
      expect(chat.live.parentSession()).toMatchObject({ key: parent.key, title: "Plan" }),
    );
    chat.emit("sessions.changed", {
      sessionKey: parent.key,
      sessionId: "parent",
      agentId: "main",
      reason: "patch",
      session: { ...parent, label: "New plan", updatedAt: 2 } satisfies GatewaySessionRow,
    });
    await vi.waitFor(() => expect(chat.live.parentSession()).toMatchObject({ title: "New plan" }));
  });
});

describe("facts from elsewhere in the application", () => {
  it("reads the assistant identity again when it changed", async () => {
    const chat = createLiveChat();
    await committed(chat);
    const load = vi.mocked(chat.host.loadAssistantIdentity);
    load.mockClear();
    chat.identity.publish(undefined);
    expect(load).toHaveBeenCalledOnce();
  });

  it("keeps the cached composer in step with the default permissions of the agent", async () => {
    const chat = createLiveChat();
    await committed(chat);
    const { host } = chat;
    const cached = () => readChatSessionSnapshot(host.chatMessagesBySession, host, host);
    const composer = { id: "model", provider: "test", name: "Model" };
    cacheChatSessionSnapshot(host.chatMessagesBySession, host, host, {
      ...cached()!,
      // SAFETY: only the default permissions of the cached composer are compared and replaced.
      composer: composer as NonNullable<NonNullable<ReturnType<typeof cached>>["composer"]>,
    });
    const agentsList: AgentsListResult = {
      ...chat.agents.current.agentsList,
      agents: [{ id: "main", kind: "agent", defaultPermissionMode: "guarded" }],
    };
    chat.agents.publish({ agentsList });
    expect(cached()?.composer).toMatchObject({ ...composer, defaultPermissionMode: "guarded" });
  });

  it("forgets a transcript whose cache was invalidated, but not one that was only evicted", async () => {
    const onSnapshotInvalidated = vi.fn();
    const chat = createLiveChat({ hooks: { onSnapshotInvalidated } });
    await committed(chat);
    const { host } = chat;
    const sessionKey = resolveChatSnapshotKey(host, { sessionKey: SESSION_KEY });
    await publishSnapshotInvalidation({ sessionKey, reason: "cache-eviction" });
    await publishSnapshotInvalidation({ sessionKey: `${sessionKey}-other` });
    expect(onSnapshotInvalidated).not.toHaveBeenCalled();
    expect(chat.engine.load().phase).toBe("committed");

    await publishSnapshotInvalidation({ sessionKey });
    expect(onSnapshotInvalidated).toHaveBeenCalledOnce();
    expect(chat.engine.load().phase).toBe("idle");

    chat.close();
    await publishSnapshotInvalidation({ sessionKey });
    expect(onSnapshotInvalidated).toHaveBeenCalledOnce();
  });
});
