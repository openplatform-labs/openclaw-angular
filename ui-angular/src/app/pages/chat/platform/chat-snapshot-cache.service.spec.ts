import { createEnvironmentInjector, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import {
  clearStoredChatSnapshots,
  deleteStoredChatSnapshot,
} from "@ui/pages/chat/session-snapshot-invalidation.ts";
import { ChatSnapshotCache } from "./chat-snapshot-cache.service";
import {
  cacheChatSessionSnapshot,
  resolveChatSnapshotKey,
  type ChatSessionSnapshot,
} from "./session-message-cache";
import { holdDatabaseOpens } from "./testing/held-database";

const target = { sessionKey: "agent:main:home" };
const createHost = () => ({
  settings: { gatewayUrl: "wss://cache.example" },
  client: { recoveryScope: "account-a", recoveryScopeReady: true },
});
const snapshot: ChatSessionSnapshot = {
  messages: ["saved"],
  pagination: { hasMore: false },
  sessionId: "session-1",
};

function mount() {
  const injector = createEnvironmentInjector(
    [ChatSnapshotCache],
    TestBed.inject(EnvironmentInjector),
  );
  return { injector, cache: injector.get(ChatSnapshotCache), host: createHost() };
}

afterEach(() => vi.restoreAllMocks());

it("passes cached transcripts to the store and paints them again", () => {
  const { cache, host } = mount();
  const write = vi.spyOn(cache.store, "write");
  cacheChatSessionSnapshot(cache.messages, host, target, snapshot);
  expect(write).toHaveBeenCalledOnce();
  expect(cache.readReady(host, target)?.messages).toEqual(["saved"]);
  host.client.recoveryScope = "account-b";
  expect(cache.readReady(host, target)).toBeNull();
});

it.each([
  ["a deleted session", (key: string) => deleteStoredChatSnapshot(key)],
  [
    "a cleared account",
    (key: string) => clearStoredChatSnapshots(key.slice(0, key.indexOf("\0") + 1)),
  ],
])("drops %s from memory", async (_name, invalidate) => {
  const { cache, host } = mount();
  cacheChatSessionSnapshot(cache.messages, host, target, snapshot);
  await invalidate(resolveChatSnapshotKey(host, target));
  expect(cache.readReady(host, target)).toBeNull();
});

it("falls back to a cold load without storage or when a read fails", async () => {
  const { cache, host } = mount();
  await expect(cache.read(host, target)).resolves.toBeNull();
  vi.spyOn(cache.store, "read").mockRejectedValue(new Error("storage"));
  await expect(cache.read(host, target)).resolves.toBeNull();
});

it("rejects a read that finishes after an account change or a deletion", async () => {
  const { cache, host } = mount();
  let finish!: (value: ChatSessionSnapshot) => void;
  const read = vi.spyOn(cache.store, "read");
  const start = () => {
    read.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    return cache.read(host, target);
  };
  const current = start();
  finish(snapshot);
  await expect(current).resolves.toBe(snapshot);

  const deleted = start();
  await deleteStoredChatSnapshot(resolveChatSnapshotKey(host, target));
  finish(snapshot);
  await expect(deleted).resolves.toBeNull();

  const moved = start();
  host.client.recoveryScope = "account-b";
  finish(snapshot);
  await expect(moved).resolves.toBeNull();
});

it("disconnects the store with its page", () => {
  const { cache, injector } = mount();
  const disconnect = vi.spyOn(cache.store, "disconnect");
  injector.destroy();
  expect(disconnect).toHaveBeenCalledOnce();
});

describe("with stored snapshots", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("localStorage", createStorageMock());
  });

  afterEach(async () => {
    TestBed.resetTestingModule();
    await clearStoredChatSnapshots();
    vi.unstubAllGlobals();
  });

  /** Saves the snapshot as a page that was closed before its delayed write. */
  async function save() {
    const { cache, host, injector } = mount();
    cacheChatSessionSnapshot(cache.messages, host, target, snapshot);
    injector.destroy();
    await cache.store.whenIdle();
  }

  it("opens a session of an earlier page warm, for the same account only", async () => {
    await save();
    const { cache, host } = mount();
    expect(cache.readReady(host, target)).toBeNull();
    await expect(cache.read(host, target)).resolves.toEqual(snapshot);
    host.client.recoveryScope = "account-b";
    await expect(cache.read(host, target)).resolves.toBeNull();
  });

  it("paints a session that was read ahead without waiting", async () => {
    await save();
    const { cache, host } = mount();
    await cache.warm(host, target);
    expect(cache.readReady(host, target)).toEqual(snapshot);
  });

  it("does not return a stored transcript to an account that signed in during the read", async () => {
    await save();
    const { cache, host } = mount();
    const { opening, release } = holdDatabaseOpens();
    const reading = cache.read(host, target);
    await vi.waitFor(() => expect(opening).toHaveBeenCalledOnce());
    host.client.recoveryScope = "account-b";
    release();
    await expect(reading).resolves.toBeNull();
    host.client.recoveryScope = "account-a";
    await expect(cache.read(host, target)).resolves.toEqual(snapshot);
  });

  it("forgets a session that another tab deleted", async () => {
    const { cache, host } = mount();
    cacheChatSessionSnapshot(cache.messages, host, target, snapshot);
    const setItem = vi.spyOn(localStorage, "setItem");
    await deleteStoredChatSnapshot(resolveChatSnapshotKey(host, target));
    const [key, newValue] = setItem.mock.calls.at(-1)!;
    cacheChatSessionSnapshot(cache.messages, host, target, snapshot);
    expect(cache.readReady(host, target)).not.toBeNull();
    window.dispatchEvent(new StorageEvent("storage", { key, newValue }));
    expect(cache.readReady(host, target)).toBeNull();
  });
});
