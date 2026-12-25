import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { createChatRunEngine, type ChatRunEngineOptions } from "./chat-run-engine";
import { createRunHost, SESSION_METHODS } from "./testing/chat-run-host";

const SESSION_KEY = "agent:main:main";

const sessionList = (patch: Partial<GatewaySessionRow> = {}) =>
  ({
    sessions: [{ key: SESSION_KEY, kind: "direct", updatedAt: 1, sessionId: "one", ...patch }],
  }) as unknown as ChatPageHost["sessionsResult"];

function setup(
  init: {
    row?: Partial<GatewaySessionRow>;
    host?: Partial<ChatPageHost>;
    snapshot?: Partial<ApplicationGatewaySnapshot>;
    cachedSession?: ChatRunEngineOptions["cachedSession"];
  } = {},
) {
  const client = Object.assign(gatewayClient(), {
    recoveryScope: "account",
    recoveryScopeReady: true,
  });
  const hello = gatewayHello(SESSION_METHODS);
  const { host } = createRunHost(client, {
    hello,
    chatRunId: "run",
    sessionsLoading: false,
    sessionsResult: sessionList(init.row),
    ...init.host,
  });
  const { gateway, publish } = createGatewayFixture({ client, hello, ...init.snapshot });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway }],
  });
  const injector = createPageInjector();
  const onDenied = vi.fn();
  const engine = injector.runInContext(() =>
    createChatRunEngine({
      paneId: "pane",
      host,
      attachmentReads: { readSignal: new AbortController().signal, abortReads: vi.fn() },
      readsReady: () => true,
      cachedSession: init.cachedSession,
      openSession: () => undefined,
      handOffDraft: () => undefined,
      onDenied,
    }),
  );
  return { host, engine, client, publish, onDenied, abort: vi.mocked(host.handleAbortChat) };
}

describe("stop", () => {
  it("stops the run that the control was shown for and keeps the draft", async () => {
    const { engine, abort } = setup();
    expect(engine.stopTarget()).toMatchObject({ runId: "run", sessionId: "one" });
    await engine.stop(engine.stopTarget()!);
    expect(abort).toHaveBeenCalledExactlyOnceWith({ preserveDraft: true, scope: undefined });
  });

  type Pane = ReturnType<typeof setup>;
  it.each<[string, (pane: Pane) => void]>([
    ["another run started", ({ host }) => (host.chatRunId = "next")],
    ["the run ended", ({ host }) => (host.chatRunId = null)],
    ["another session is shown", ({ host }) => (host.sessionKey = "agent:main:other")],
    [
      "the session was replaced",
      ({ host }) => (host.sessionsResult = sessionList({ sessionId: "two" })),
    ],
    ["the pane has another client", ({ host }) => (host.client = gatewayClient())],
    ["the gateway has another client", ({ publish }) => publish({ client: gatewayClient() })],
    [
      "another account signed in",
      ({ publish }) => {
        const hello = gatewayHello(SESSION_METHODS);
        publish({ hello: { ...hello, auth: { ...hello.auth, recoveryScope: "other" } } });
      },
    ],
    ["the account is not known yet", ({ client }) => (client.recoveryScopeReady = false)],
  ])("does nothing when %s", async (_name, change) => {
    const pane = setup();
    const target = pane.engine.stopTarget()!;
    change(pane);
    await pane.engine.stop(target);
    expect(pane.abort).not.toHaveBeenCalled();
    expect(pane.onDenied).not.toHaveBeenCalled();
  });

  it("still stops when the session id only became known, or is unknown for now", async () => {
    const { host, engine, abort } = setup({ row: { sessionId: undefined } });
    const early = engine.stopTarget()!;
    expect(early.sessionId).toBeUndefined();
    host.sessionsResult = sessionList();
    expect(engine.stopTarget()).toMatchObject({ sessionId: "one" });
    await engine.stop(early);
    const known = engine.stopTarget()!;
    host.sessionsResult = null;
    await engine.stop(known);
    expect(abort).toHaveBeenCalledTimes(2);
  });

  it("stops the runs of a session that the pane does not follow itself", async () => {
    const { host, engine, abort } = setup({
      host: { chatRunId: null },
      row: { hasActiveRun: true, activeRunIds: ["a", "b"], status: "running" },
    });
    const target = engine.stopTarget()!;
    expect(target).toMatchObject({ runId: null, activeRunIds: ["a", "b"] });
    const active = { hasActiveRun: true, status: "running" } as const;
    host.sessionsResult = sessionList({ ...active, activeRunIds: ["b", "a"] });
    expect(engine.stopTarget()).toBe(target);
    await engine.stop(target);
    expect(abort).toHaveBeenCalledOnce();
    host.sessionsResult = sessionList({ ...active, activeRunIds: ["b", "c"] });
    expect(engine.stopTarget()).not.toBe(target);
    await engine.stop(target);
    expect(abort).toHaveBeenCalledOnce();
  });

  it("says once why a revoked Stop was refused", async () => {
    const { engine, publish, abort, onDenied } = setup();
    const target = engine.stopTarget()!;
    publish({ hello: gatewayHello(SESSION_METHODS, ["operator.read"]) });
    expect(engine.stopTarget()).toBeNull();
    await engine.stop(target);
    expect(onDenied).toHaveBeenCalledOnce();
    expect(abort).not.toHaveBeenCalled();
  });
});

describe("participation", () => {
  const viewer = { sharingRole: "viewer", visibility: "read-only" } as const;

  it("keeps a limit while the list reloads, but not for another session", () => {
    const { host, engine } = setup({ row: viewer });
    expect(engine.participationBlocked()).toBe(true);
    expect(engine.stopTarget()).toBeNull();
    host.sessionsLoading = true;
    host.sessionsResult = null;
    expect(engine.participationBlocked()).toBe(true);
    host.sessionKey = "agent:main:other";
    expect(engine.participationBlocked()).toBe(false);
    host.sessionKey = SESSION_KEY;
    expect(engine.participationBlocked()).toBe(true);
    host.sessionsLoading = false;
    expect(engine.participationBlocked()).toBe(false);
  });

  it("remembers the limit even when nothing on screen asked for it", () => {
    const { host, engine } = setup({ row: viewer });
    TestBed.tick();
    host.sessionsLoading = true;
    host.sessionsResult = null;
    expect(engine.participationBlocked()).toBe(true);
  });

  it("lifts the limit when the session is opened up", () => {
    const { host, engine } = setup({ row: viewer });
    expect(engine.participationBlocked()).toBe(true);
    host.sessionsResult = sessionList({ sharingRole: "member", visibility: "shared" });
    expect(engine.participationBlocked()).toBe(false);
    host.sessionsLoading = true;
    host.sessionsResult = null;
    expect(engine.participationBlocked()).toBe(false);
  });

  it("uses the cached session until the gateway reports it", () => {
    const host = { chatRunId: null, sessionsResult: null };
    const cached = (more: object) => {
      TestBed.resetTestingModule();
      return setup({
        host,
        cachedSession: () => ({ unarchiveAllowed: false, runActive: true, ...more }),
      }).engine;
    };
    const blocked = cached(viewer);
    expect(blocked.participationBlocked()).toBe(true);
    expect(blocked.stopTarget()).toBeNull();
    const own = cached({ sharingRole: "owner" });
    expect(own.participationBlocked()).toBe(false);
    expect(own.stopTarget()).toMatchObject({ runId: null });
  });

  it("does not limit catalog sessions", () => {
    const { engine } = setup({ row: viewer, host: { sessionKey: "catalog:codex:host:thread" } });
    expect(engine.participationBlocked()).toBe(false);
  });
});
