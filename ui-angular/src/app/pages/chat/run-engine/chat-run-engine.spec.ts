import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayHello,
  mockDocumentVisibility,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { createChatRunEngine, type ChatRunEngineOptions } from "./chat-run-engine";
import {
  createRunHost,
  historyClient,
  historyPage,
  sequences,
  SESSION_METHODS,
  type HistoryHandler,
} from "./testing/chat-run-host";

const SESSION_KEY = "agent:main:main";

function setup(
  read: HistoryHandler = () => historyPage([1, 2]),
  init: {
    host?: Partial<ChatPageHost>;
    scopes?: string[];
    options?: Partial<ChatRunEngineOptions>;
  } = {},
) {
  const { client, request } = historyClient(read);
  const hello = gatewayHello(SESSION_METHODS, init.scopes);
  const { host, sessions } = createRunHost(client, { hello, ...init.host });
  const gateway = createGatewayFixture({ client, hello });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway.gateway }],
  });
  const injector = createPageInjector();
  const hooks = {
    openSession: vi.fn((_key: string): boolean | void => undefined),
    handOffDraft: vi.fn(),
    onDenied: vi.fn(),
    onIncompleteRestore: vi.fn(),
    beforeRefresh: vi.fn(),
  };
  const attachmentReads = { readSignal: new AbortController().signal, abortReads: vi.fn() };
  const engine = injector.runInContext(() =>
    createChatRunEngine({
      paneId: "pane",
      host,
      attachmentReads,
      readsReady: () => true,
      ...hooks,
      ...init.options,
    }),
  );
  /** What the pane does when the gateway snapshot changes. */
  const setConnection = (patch: Partial<ApplicationGatewaySnapshot>) => {
    gateway.publish(patch);
    host.connected = gateway.gateway.snapshot.phase === "connected";
    host.client = gateway.gateway.snapshot.client;
  };
  return { host, sessions, engine, injector, request, hooks, attachmentReads, setConnection };
}

function sessionRow(patch: Partial<GatewaySessionRow>) {
  return {
    sessionsResult: { sessions: [{ key: SESSION_KEY, kind: "direct", updatedAt: 1, ...patch }] },
  } as unknown as Partial<ChatPageHost>;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("history", () => {
  it("moves from an unavailable first transcript to a committed one", async () => {
    const response = Promise.withResolvers<unknown>();
    const { host, engine } = setup(() => response.promise);
    expect(engine.load()).toMatchObject({ phase: "idle", loading: false });

    const read = engine.loadHistory({ startup: true });
    expect(engine.load()).toMatchObject({ phase: "in-flight", loading: true, startup: true });
    expect(engine.initialHistoryUnavailable()).toBe(true);

    response.resolve(historyPage([1, 2]));
    await read;
    expect(engine.load()).toMatchObject({ phase: "committed", loading: false });
    expect(engine.initialHistoryUnavailable()).toBe(false);
    expect(sequences(engine.nonText().chatMessages ?? [])).toEqual([1, 2]);
    expect(host.currentSessionId).toBe("physical-session");
  });

  it("waits for a connection and loads once it is there", async () => {
    const { host, engine, request } = setup(undefined, { host: { connected: false } });
    await engine.loadHistory({ startup: true });
    expect(engine.load()).toMatchObject({ phase: "pending-connection", loading: true });
    expect(request).not.toHaveBeenCalled();
    host.connected = true;
    expect(await engine.resume()).toBe(true);
    expect(request.mock.calls[0]?.[0]).toBe("chat.startup");
  });

  it("ignores an answer from a connection that was replaced", async () => {
    const response = Promise.withResolvers<unknown>();
    const { host, engine } = setup(() => response.promise);
    const read = engine.loadHistory();
    host.connectionEpoch += 1;
    expect(engine.load().phase).toBe("pending-connection");
    response.resolve(historyPage([1, 2]));
    expect(await read).toBeUndefined();
    expect(host.chatMessages).toEqual([]);
    expect(engine.load()).toMatchObject({ phase: "pending-connection", loading: true });
  });

  it("does not report the load of another conversation", async () => {
    const { host, engine } = setup();
    await engine.loadHistory();
    host.sessionKey = "agent:main:other";
    expect(engine.load().phase).toBe("idle");
    // Reading must not have retired the load: that is the engine functions' job.
    expect(chatHistoryRequests(host).historyLoad.phase).toBe("committed");
  });

  it("keeps the message of a failed load and starts over on refresh", async () => {
    let fail = true;
    const { engine, hooks, request } = setup(() => {
      if (fail) {
        throw new GatewayRequestError({ code: "INVALID_REQUEST", message: "broken transcript" });
      }
      return historyPage([1]);
    });
    await engine.loadHistory({ startup: true });
    expect(engine.load()).toMatchObject({ phase: "failed", startup: true, retryable: false });
    expect(engine.load().message).toContain("broken transcript");

    fail = false;
    const read = engine.refresh();
    expect(hooks.beforeRefresh).toHaveBeenCalledOnce();
    await read;
    expect(engine.load()).toMatchObject({ phase: "committed", message: null });
    // One read of the transcript, and the metadata of the session with it.
    const methods = request.mock.calls.map(([method]) => method);
    expect(methods.filter((method) => method === "chat.startup")).toHaveLength(2);
    expect(methods).toContain("chat.metadata");
  });

  it("clears the transcript when the read scope is missing", async () => {
    const { host, engine } = setup(
      () => {
        throw new GatewayRequestError({
          code: "INVALID_REQUEST",
          message: "missing scope: operator.read",
          details: { code: "MISSING_SCOPE", missingScope: "operator.read" },
        });
      },
      { host: { chatMessages: [{ role: "user", content: "secret" }] } },
    );
    await engine.loadHistory();
    expect(engine.load().phase).toBe("failed");
    expect(engine.load().message).toContain("read access");
    expect(host.chatMessages).toEqual([]);
  });

  it("shows that a busy gateway is retried", async () => {
    vi.useFakeTimers();
    let busy = true;
    const { engine } = setup(() => {
      if (busy) {
        busy = false;
        throw new GatewayRequestError({
          code: "UNAVAILABLE",
          message: "starting",
          retryable: true,
          retryAfterMs: 500,
        });
      }
      return historyPage([1]);
    });
    const read = engine.loadHistory();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.retrying()).toBe(true);
    await vi.advanceTimersByTimeAsync(5_000);
    await read;
    expect(engine.retrying()).toBe(false);
    expect(engine.load().phase).toBe("committed");
  });

  it("stops reading while hidden and reads again when shown", async () => {
    const answers: PromiseWithResolvers<unknown>[] = [];
    const { host, engine, request } = setup(() => {
      const answer = Promise.withResolvers<unknown>();
      answers.push(answer);
      return answer.promise;
    });
    void engine.loadHistory({ startup: true });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    engine.suspend();
    expect(engine.load()).toMatchObject({ phase: "pending-presentation", loading: true });
    expect(request.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);

    const resumed = engine.resume();
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!.resolve(historyPage([1, 2]));
    expect(await resumed).toBe(true);
    expect(sequences(host.chatMessages)).toEqual([1, 2]);
    expect(engine.resume()).toBeUndefined();
  });

  it("reads what a run wrote while the pane was hidden", async () => {
    let lastRunId = "first";
    const { host, engine, request } = setup(
      () =>
        historyPage([1, 2], {
          sessionInfo: {
            key: SESSION_KEY,
            kind: "direct",
            sessionId: "physical-session",
            updatedAt: 1,
            lastRunId,
          },
        }),
      { host: sessionRow({ lastRunId }) },
    );
    await engine.loadHistory();
    engine.suspend();
    expect(engine.resume()).toBeUndefined();

    engine.suspend();
    lastRunId = "second";
    Object.assign(host, sessionRow({ lastRunId }));
    expect(await engine.resume()).toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(engine.resume()).toBeUndefined();
  });

  it("reloads for the commands and Stop, which know only the page state", async () => {
    const { host, engine, request } = setup();
    await engine.loadHistory();
    request.mockClear();
    await host.refreshCurrentChat?.();
    await vi.waitFor(() => expect(engine.load().phase).toBe("committed"));
    expect(request.mock.calls.filter(([method]) => method === "chat.history")).toHaveLength(1);
  });

  it("shows why something failed until it is cleared", () => {
    const { host, engine, injector } = setup();
    expect(engine.errors()).toMatchObject({ lastError: null, chatError: null });
    host.chatError = "The message was refused";
    expect(engine.errors().chatError).toBe("The message was refused");
    const shown = engine.errors();
    host.chatError = "The message was refused";
    expect(engine.errors()).toBe(shown);
    host.chatError = null;
    expect(engine.errors().chatError).toBeNull();
    injector.destroy();
    host.chatError = "Late";
    expect(engine.errors().chatError).toBeNull();
  });

  it("re-reads a run that went silent once the gateway no longer runs it", async () => {
    vi.useFakeTimers();
    mockDocumentVisibility();
    const { host, engine, sessions, request } = setup();
    const load = engine.loadHistory();
    await vi.advanceTimersByTimeAsync(0);
    await load;
    host.chatRunId = "run";
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sessions.describe).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(sessions.describe).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("subscribes, reports a refusal as a failed load and releases on destroy", async () => {
    const { host, engine, injector, sessions } = setup();
    sessions.subscribeMessages.mockRejectedValueOnce(new Error("not yours"));
    expect(await engine.subscribe()).toBe(false);
    expect(engine.load()).toMatchObject({ phase: "failed" });
    expect(await engine.subscribe({ force: true })).toBe(true);
    expect(engine.load().phase).toBe("idle");
    injector.destroy();
    expect(sessions.unsubscribeMessages).toHaveBeenCalledWith({ key: SESSION_KEY });
    expect(host.historyRecoveryChanged).toBeUndefined();
  });
});

describe("rewind, fork and branches", () => {
  it("rewinds, restores the message and reloads", async () => {
    const { host, engine, sessions, attachmentReads, hooks } = setup();
    await engine.loadHistory();
    sessions.rewind.mockResolvedValue({
      editorText: "Message 1",
      editorAttachments: [{ type: "image", mimeType: "image/png", data: "not base64" }],
    });
    expect(await engine.rewind("source-1")).toBe(true);
    expect(sessions.rewind).toHaveBeenCalledWith(SESSION_KEY, "source-1", { agentId: undefined });
    expect(host.chatMessage).toBe("Message 1");
    expect(hooks.onIncompleteRestore).toHaveBeenCalledOnce();
    expect(attachmentReads.abortReads).toHaveBeenCalledOnce();
    expect(engine.load().phase).toBe("committed");
  });

  it("keeps a draft that was written while the rewind ran", async () => {
    const { host, engine, sessions } = setup();
    await engine.loadHistory();
    const result = Promise.withResolvers<unknown>();
    sessions.rewind.mockReturnValue(result.promise);
    const rewinding = engine.rewind("source-1");
    host.chatMessage = "typed meanwhile";
    result.resolve({ editorText: "Message 1" });
    expect(await rewinding).toBe(false);
    expect(host.chatMessage).toBe("typed meanwhile");
  });

  it("refuses without the scope, and never rewinds an archived session", async () => {
    const { host, engine, sessions, hooks } = setup(undefined, { scopes: ["operator.write"] });
    expect(engine.canRewind()).toBe(false);
    expect(await engine.rewind("source-1")).toBe(false);
    expect(await engine.switchBranch("leaf")).toBe(false);
    expect(await engine.reset()).toBe("failed");
    expect(hooks.onDenied).toHaveBeenCalledTimes(3);
    expect(sessions.rewind).not.toHaveBeenCalled();
    expect(sessions.switchBranch).not.toHaveBeenCalled();
    expect(sessions.reset).not.toHaveBeenCalled();

    const archived = setupAgain({ selectedChatSessionArchived: true });
    expect(archived.engine.access().rewind.allowed).toBe(true);
    expect(archived.engine.canRewind()).toBe(false);
    expect(await archived.engine.rewind("source-1")).toBe(false);
    expect(host.chatError ?? null).toBeNull();
  });

  it("opens a fork with its draft", async () => {
    const { engine, sessions, hooks } = setup(undefined, { scopes: ["operator.write"] });
    sessions.forkAtMessage.mockResolvedValue({
      sessionKey: "agent:main:fork",
      editorText: "Try again",
    });
    expect(await engine.fork("source-1")).toBe(true);
    expect(hooks.openSession).toHaveBeenCalledWith("agent:main:fork");
    expect(hooks.handOffDraft).toHaveBeenCalledWith(
      "agent:main:fork",
      expect.objectContaining({ draft: "Try again", attachments: [] }),
    );
  });

  it("does not open a fork after the reader moved on, or when the pane refuses", async () => {
    const { host, engine, sessions, hooks } = setup();
    const result = Promise.withResolvers<unknown>();
    sessions.forkAtMessage.mockReturnValueOnce(result.promise);
    const forking = engine.fork("source-1");
    host.sessionKey = "agent:main:other";
    result.resolve({ sessionKey: "agent:main:fork" });
    expect(await forking).toBe(false);
    expect(hooks.openSession).not.toHaveBeenCalled();

    hooks.openSession.mockReturnValue(false);
    expect(await engine.fork("source-1")).toBe(false);
    expect(hooks.handOffDraft).not.toHaveBeenCalled();

    sessions.forkAtMessage.mockRejectedValue(new Error("no such message"));
    expect(await engine.fork("source-1")).toBe(false);
    expect(host.chatError).toContain("no such message");
  });

  it("loads branches on demand, reports failures and switches", async () => {
    const { host, engine, sessions } = setup();
    await engine.loadHistory();
    expect(sessions.listBranches).not.toHaveBeenCalled();
    sessions.listBranches.mockRejectedValueOnce(new Error("busy"));
    await engine.loadBranches();
    expect(engine.branchQuery()).toMatchObject({ status: "error" });
    sessions.listBranches.mockResolvedValue([{ leafEntryId: "leaf" }]);
    await engine.loadBranches({ retry: true });
    expect(engine.branchQuery()).toEqual({ status: "ready" });
    expect(engine.branches()).toEqual([{ leafEntryId: "leaf" }]);

    expect(await engine.switchBranch("leaf")).toBe(true);
    expect(sessions.switchBranch).toHaveBeenCalledWith(SESSION_KEY, "leaf", { agentId: undefined });
    host.sessionKey = "agent:main:other";
    expect(engine.branches()).toEqual([]);
    expect(engine.branchQuery()).toEqual({ status: "idle" });
  });

  it("tells the three reset outcomes apart", async () => {
    const { host, engine, sessions } = setup();
    await engine.loadHistory();
    sessions.reset.mockResolvedValueOnce("not-started");
    expect(await engine.reset()).toBe("failed");
    expect(sequences(host.chatMessages)).toEqual([1, 2]);
    sessions.reset.mockResolvedValueOnce("uncertain");
    expect(await engine.reset()).toBe("uncertain");
    expect(host.chatError).toContain("may have completed");
    expect(await engine.reset()).toBe("completed");
  });
});

describe("stop", () => {
  it("stops the run the reader saw and nothing else", async () => {
    const { host, engine } = setup(undefined, { host: { chatRunId: "run" } });
    const target = engine.stopTarget()!;
    expect(target).toMatchObject({ runId: "run", sessionKey: SESSION_KEY });
    host.chatRunId = "next";
    await engine.stop(target);
    expect(host.handleAbortChat).not.toHaveBeenCalled();
    await engine.stop(engine.stopTarget()!);
    expect(host.handleAbortChat).toHaveBeenCalledWith({ preserveDraft: true, scope: undefined });
    host.chatRunId = null;
    expect(engine.stopTarget()).toBeNull();
  });

  it("offers a session run, but not to someone who may only read", () => {
    const active = sessionRow({ hasActiveRun: true, activeRunIds: ["other"], status: "running" });
    expect(setup(undefined, { host: active }).engine.stopTarget()).toMatchObject({ runId: null });
    const viewer = sessionRow({
      hasActiveRun: true,
      activeRunIds: ["other"],
      sharingRole: "viewer",
      visibility: "suggest",
    });
    expect(setupAgain(viewer).engine.stopTarget()).toBeNull();
  });

  it("keeps Stop available offline only when the account can be verified later", () => {
    const { engine, setConnection } = setup(undefined, { host: { chatRunId: "run" } });
    setConnection({ phase: "reconnecting" });
    expect(engine.stopTarget()).toBeNull();
    const hello = gatewayHello(SESSION_METHODS);
    setConnection({ hello: { ...hello, auth: { ...hello.auth, recoveryScope: "account" } } });
    expect(engine.stopTarget()).toMatchObject({ runId: "run" });
  });
});

it("releases everything it added to the pane state", async () => {
  const previous = vi.fn();
  const { host, engine, injector, request } = setup(() => new Promise(() => undefined), {
    host: { historyRecoveryChanged: previous },
  });
  const read = engine.loadHistory();
  await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
  injector.destroy();
  expect(await read).toBeUndefined();
  expect(request.mock.calls[0]?.[2]?.signal?.aborted).toBe(true);
  expect(host.historyRecoveryChanged).toBe(previous);
});

function setupAgain(host: Partial<ChatPageHost>) {
  TestBed.resetTestingModule();
  return setup(undefined, { host });
}
