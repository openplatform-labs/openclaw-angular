import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prewarmChatSnapshot } from "@ui/pages/chat/chat-snapshot-prewarm.ts";
import { loadChatRoute } from "@ui/pages/chat/route-loader.ts";
import {
  createSessionRouteContext,
  createSessionRouteRow,
  sessionRouteListResult,
  sessionRouteKey,
  sessionRouteUuid,
} from "@ui/pages/chat/route-resolution.test-support.ts";
import { clearStoredChatSnapshots } from "@ui/pages/chat/session-snapshot-invalidation.ts";
import {
  readPrewarmedChatSnapshot,
  SessionSnapshotStore,
} from "@ui/pages/chat/session-snapshot-store.ts";
import { writeSnapshotFixture } from "@ui/pages/chat/session-snapshot.test-support.ts";
import { holdDatabaseOpens } from "./testing/held-database";

const prefix = 'scope:["ws://snapshot.example","account-a"]\u0000';
const snapshot = {
  messages: [{ role: "assistant", content: "Remembered transcript" }],
  sessionId: "stored-session",
  pagination: { hasMore: false, completeSnapshot: true } as const,
};

beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(async () => {
  await clearStoredChatSnapshots();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function setup(key = sessionRouteKey, storedPrefix = prefix) {
  const store = new SessionSnapshotStore();
  writeSnapshotFixture(store, storedPrefix + key, snapshot);
  await store.flush();
  void prewarmChatSnapshot(storedPrefix + key);
  return createContext();
}

function createContext() {
  const fixture = createSessionRouteContext();
  Object.defineProperty(fixture.context.gateway, "connection", {
    value: { gatewayUrl: "ws://snapshot.example" },
  });
  Object.assign(fixture.context.gateway.snapshot.client!, { offlineRecoveryScope: "account-a" });
  return fixture;
}

it("keeps cached roster admission ahead of a prewarmed full-UUID snapshot", async () => {
  const { context, request } = await setup();
  await context.sessions.whenCachedRosterSettled();
  context.gateway.snapshot.phase = "connecting";
  context.sessions.state.result = sessionRouteListResult([createSessionRouteRow()]);
  context.sessions.state.resultCached = true;
  Object.defineProperty(context.sessions, "cachedRoutingDefaults", {
    value: { mainKey: "main", scope: "per-sender" },
  });
  const result = await loadChatRoute(
    context,
    { pathname: `/chat/roboclaw/${sessionRouteUuid.replaceAll("-", "")}`, search: "", hash: "" },
    "chat",
    new AbortController().signal,
  );
  expect(result).toMatchObject({
    kind: "session",
    sessionKey: sessionRouteKey,
    sessionResolutionFromCache: "roster",
  });
  expect(request).not.toHaveBeenCalled();
});

it.each([sessionRouteUuid, sessionRouteUuid.replaceAll("-", "")])(
  "admits an off-roster full UUID %s from the scoped snapshot and leaves it for the pane",
  async (id) => {
    const { context, request } = await setup();
    const resolving = Promise.withResolvers<"waiting for resolve">();
    request.mockImplementation(() => {
      resolving.resolve("waiting for resolve");
      return new Promise(() => {});
    });
    const result = await Promise.race([
      loadChatRoute(
        context,
        { pathname: `/chat/roboclaw/${id}`, search: "", hash: "" },
        "chat",
        new AbortController().signal,
      ),
      resolving.promise,
    ]);
    expect(result).toMatchObject({
      kind: "session",
      sessionKey: sessionRouteKey,
      sessionResolutionFromCache: "snapshot",
    });
    expect(result).not.toHaveProperty("canonicalLocation");
    expect(request).not.toHaveBeenCalled();
    const prewarmed = await readPrewarmedChatSnapshot(prefix + sessionRouteKey);
    expect(prewarmed).toEqual(snapshot);
    expect(await new SessionSnapshotStore().read(prefix + sessionRouteKey)).toBe(prewarmed);
  },
);

it.each([
  [
    "other account",
    sessionRouteKey,
    'scope:["ws://snapshot.example","account-b"]\u0000',
    sessionRouteUuid,
  ],
  [
    "other host",
    sessionRouteKey,
    'scope:["ws://other.example","account-a"]\u0000',
    sessionRouteUuid,
  ],
  ["other agent", sessionRouteKey.replace("roboclaw", "other"), prefix, sessionRouteUuid],
  ["different UUID", sessionRouteKey.replace("12345678", "87654321"), prefix, sessionRouteUuid],
  ["short prefix", sessionRouteKey, prefix, "12345678"],
  ["slug only", sessionRouteKey, prefix, "remembered-transcript"],
])("waits for authority with %s", async (_name, key, storedPrefix, id) => {
  const { context, request } = await setup(key, storedPrefix);
  request.mockResolvedValue({ ok: false });
  const result = await loadChatRoute(
    context,
    { pathname: `/chat/roboclaw/${id}`, search: "", hash: "" },
    "chat",
    new AbortController().signal,
  );
  expect(result).toMatchObject({ kind: "missing-session" });
  expect(request).toHaveBeenCalled();
});

it.each([
  { response: { ok: false }, expected: { kind: "missing-session" } },
  {
    response: {
      ok: true,
      key: "agent:roboclaw:chat:87654321-90ab-cdef-1234-567890abcdef",
      agentId: "roboclaw",
    },
    expected: {
      kind: "session",
      sessionKey: "agent:roboclaw:chat:87654321-90ab-cdef-1234-567890abcdef",
      agentId: "roboclaw",
    },
  },
  {
    response: { ok: true, key: `agent:other:thread:${sessionRouteUuid}`, agentId: "other" },
    expected: {
      kind: "session",
      sessionKey: `agent:other:thread:${sessionRouteUuid}`,
      agentId: "other",
    },
  },
])("replaces cached admission with $response", async ({ response, expected }) => {
  const { context, request } = await setup();
  const location = { pathname: `/chat/roboclaw/${sessionRouteUuid}`, search: "", hash: "" };
  const initial = await loadChatRoute(context, location, "chat", new AbortController().signal);
  expect(initial).toMatchObject({ kind: "session", sessionKey: sessionRouteKey });
  request.mockResolvedValue(response);
  const result = await loadChatRoute(context, location, "chat", new AbortController().signal, {
    sessionKey: sessionRouteKey,
  });
  expect(result).toMatchObject(expected);
  expect(result).not.toHaveProperty("sessionResolutionFromCache");
});

it.each(["reconnect", "account change"])(
  "does not admit a snapshot across %s during its read",
  async (change) => {
    const store = new SessionSnapshotStore();
    writeSnapshotFixture(store, prefix + sessionRouteKey, snapshot);
    await store.flush();
    const { release } = holdDatabaseOpens();
    void prewarmChatSnapshot(prefix + sessionRouteKey);
    const { context, request } = createContext();
    let revision = 0;
    Object.defineProperty(context.gateway, "connectionRevision", { get: () => revision });
    const loading = loadChatRoute(
      context,
      { pathname: `/chat/roboclaw/${sessionRouteUuid}`, search: "", hash: "" },
      "chat",
      new AbortController().signal,
    );
    await vi.dynamicImportSettled();
    if (change === "reconnect") {
      revision++;
    } else {
      Object.assign(context.gateway.snapshot.client!, { offlineRecoveryScope: "account-b" });
    }
    release();
    expect(await loading).toMatchObject({ kind: "missing-session" });
    expect(request).toHaveBeenCalled();
  },
);
