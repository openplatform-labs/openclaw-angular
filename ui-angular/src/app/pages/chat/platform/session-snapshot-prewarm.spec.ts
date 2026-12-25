import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import {
  peekPrewarmedChatSnapshot,
  prewarmChatSnapshot,
} from "@ui/pages/chat/chat-snapshot-prewarm.ts";
import type { ChatSessionSnapshot } from "./session-message-cache";
import {
  publishSnapshotInvalidation,
  subscribeSnapshotInvalidation,
} from "@ui/pages/chat/session-snapshot-invalidation-events.ts";
import { clearStoredChatSnapshots } from "@ui/pages/chat/session-snapshot-invalidation.ts";
import {
  readPrewarmedChatSnapshot,
  SessionSnapshotStore,
  waitForPrewarmedChatSnapshot,
} from "@ui/pages/chat/session-snapshot-store.ts";
import { writeSnapshotFixture } from "@ui/pages/chat/session-snapshot.test-support.ts";
import {
  DETAILS_DESKTOP,
  DETAILS_ENVIRONMENT,
  DETAILS_OBSERVERS,
} from "../../../chat/details/shell/chat-details-loader";
import { holdDatabaseOpens } from "./testing/held-database";

const key = 'scope:["wss://cache.example","account-a"]\u0000agent:main:routed';
const otherKey = 'scope:["wss://cache.example","account-a"]\u0000agent:main:other';
const stored: ChatSessionSnapshot = {
  messages: [{ role: "assistant", content: "Stored conversation" }],
  sessionId: "session-1",
  pagination: { hasMore: false, completeSnapshot: true },
  deltaCursor: "stored-cursor",
};

async function seed() {
  const writer = new SessionSnapshotStore();
  writeSnapshotFixture(writer, key, stored);
  writeSnapshotFixture(writer, otherKey, { ...stored, sessionId: "other-session" });
  await writer.flush();
  return writer;
}

async function prewarm() {
  const writer = await seed();
  const open = vi.spyOn(indexedDB, "open");
  void prewarmChatSnapshot(key);
  return { writer, open, reader: new SessionSnapshotStore() };
}

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("localStorage", createStorageMock());
});
afterEach(async () => {
  document.documentElement.removeAttribute("data-openclaw-warm-frame");
  vi.restoreAllMocks();
  await clearStoredChatSnapshots();
  vi.unstubAllGlobals();
});

describe("routed transcript prewarm", () => {
  it.each(["missing", "read-error"] as const)(
    "releases the warm frame when the transcript cache is unavailable: %s",
    async (failure) => {
      if (failure === "read-error") {
        await seed();
        vi.spyOn(IDBObjectStore.prototype, "get").mockImplementationOnce(() => {
          throw new DOMException("Cache read failed", "UnknownError");
        });
      }
      document.documentElement.setAttribute("data-openclaw-warm-frame", "holding");
      await prewarmChatSnapshot(key);
      expect(document.documentElement.hasAttribute("data-openclaw-warm-frame")).toBe(false);
    },
  );

  it.each([
    { viewport: 1000, wide: true, details: true, loads: 0 },
    { viewport: 2200, wide: true, details: true, loads: 1 },
    { viewport: 2200, wide: false, details: true, loads: 0 },
    { viewport: 2200, wide: true, details: false, loads: 0 },
  ])("prewarms wide Details only in its saved viewport: $viewport/$wide", async (scenario) => {
    vi.stubGlobal("innerWidth", scenario.viewport);
    const loads = [DETAILS_DESKTOP, DETAILS_OBSERVERS, DETAILS_ENVIRONMENT].map((part) =>
      vi.spyOn(part, "load"),
    );
    const writer = new SessionSnapshotStore();
    const snapshot = {
      ...stored,
      details: scenario.details
        ? {
            locale: "en",
            docking: { layout: '[2200,224,false,"horizontal","main",null]', wide: scenario.wide },
          }
        : undefined,
    };
    writeSnapshotFixture(writer, key, snapshot);
    await writer.flush();
    await prewarmChatSnapshot(key);
    const admission = waitForPrewarmedChatSnapshot(key);
    expect(Boolean(admission)).toBe(scenario.loads > 0);
    await admission;
    for (const load of loads) {
      expect(load).toHaveBeenCalledTimes(scenario.loads);
    }
    expect(await writer.read(key)).toEqual(snapshot);
  });

  it("publishes scoped invalidation before database cleanup settles", async () => {
    const scopePrefix = key.slice(0, key.indexOf("\u0000") + 1);
    const listener = vi.fn();
    onTestFinished(subscribeSnapshotInvalidation(listener));
    const cleanup = clearStoredChatSnapshots(scopePrefix);
    expect(listener).toHaveBeenCalledWith({ scopePrefix });
    await cleanup;
  });

  it("starts the database read at once and shares it with a reader", async () => {
    await seed();
    const read = vi.spyOn(IDBObjectStore.prototype, "get");
    const open = vi.spyOn(indexedDB, "open");
    document.documentElement.setAttribute("data-openclaw-warm-frame", "holding");
    const warming = prewarmChatSnapshot(key);
    expect(open).toHaveBeenCalledOnce();
    const reader = new SessionSnapshotStore();
    expect(await reader.read(key)).toEqual(stored);
    await warming;
    expect(read).toHaveBeenCalledExactlyOnceWith(key);
    expect(open).toHaveBeenCalledOnce();
    expect(document.documentElement.getAttribute("data-openclaw-warm-frame")).toBe("holding");
  });

  it("starts before consumption and reuses the matching read only once", async () => {
    const { open, reader } = await prewarm();
    expect(reader.readReady(key)).toBeUndefined();
    const ready = await readPrewarmedChatSnapshot(key);
    expect(open).toHaveBeenCalledOnce();
    expect(reader.readReady(otherKey)).toBeUndefined();
    expect(reader.readReady(key)).toBe(ready);
    expect(ready).toEqual(stored);
    expect(reader.readReady(key)).toBeUndefined();
    expect(open).toHaveBeenCalledOnce();
    expect(await reader.read(key)).toEqual(stored);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("leaves the prewarm available when another session reads normally", async () => {
    const { open, reader } = await prewarm();
    expect(await reader.read(otherKey)).toEqual({ ...stored, sessionId: "other-session" });
    expect(await reader.read(key)).toEqual(stored);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it.each(["session", "all", "clear"] as const)(
    "drops an in-flight prewarm on %s invalidation",
    async (scope) => {
      const { open, reader } = await prewarm();
      await vi.dynamicImportSettled();
      document.documentElement.setAttribute("data-openclaw-warm-frame", "holding");
      await (scope === "clear"
        ? clearStoredChatSnapshots()
        : publishSnapshotInvalidation(scope === "session" ? { sessionKey: key } : {}));
      expect(document.documentElement.hasAttribute("data-openclaw-warm-frame")).toBe(false);
      expect(open).toHaveBeenCalledOnce();
      expect(await reader.read(key)).toEqual(scope === "clear" ? null : stored);
      expect(open).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps the routed prewarm when another session is invalidated", async () => {
    const { open, reader } = await prewarm();
    await publishSnapshotInvalidation({ sessionKey: otherKey });
    expect(await reader.read(key)).toEqual(stored);
    expect(open).toHaveBeenCalledOnce();
  });

  it.each(["write", "forget"] as const)(
    "retires a completed prewarm before a later %s",
    async (change) => {
      const writer = await seed();
      const open = vi.spyOn(indexedDB, "open");
      void prewarmChatSnapshot(key);
      expect(await peekPrewarmedChatSnapshot()?.promise).toMatchObject({ sessionKey: key });
      const latest = { ...stored, deltaCursor: "latest-cursor" };
      if (change === "write") {
        writeSnapshotFixture(writer, key, latest);
        await writer.flush();
      } else {
        writer.forget(key);
      }
      open.mockClear();
      expect(await writer.read(key)).toEqual(change === "write" ? latest : stored);
      expect(open).toHaveBeenCalledOnce();
    },
  );

  it.each(["session", "all"] as const)(
    "fences a consumed pending read on %s invalidation",
    async (scope) => {
      await seed();
      const { release } = holdDatabaseOpens();
      void prewarmChatSnapshot(key);
      const reader = new SessionSnapshotStore();
      reader.connect();
      try {
        const reading = reader.read(key);
        await publishSnapshotInvalidation(scope === "session" ? { sessionKey: key } : {});
        release();
        expect(await reading).toBeNull();
      } finally {
        reader.disconnect();
        await reader.whenIdle();
      }
    },
  );
});
