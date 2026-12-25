import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import { loadChatHistory } from "@ui/pages/chat/chat-history.ts";
import { readChatSessionSnapshot } from "@ui/pages/chat/session-message-cache.ts";
import { afterEach, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { trackChatHistoryFields } from "./chat-history-view";
import { trackChatRunFields } from "./chat-run-view";
import { createOlderHistory, type CatalogOlderHistory } from "./older-history";
import {
  createRunHost,
  historyClient,
  historyPage,
  historyTail,
  sequences,
  type HistoryHandler,
} from "./testing/chat-run-host";

async function setup(read: HistoryHandler, catalog?: CatalogOlderHistory) {
  const { client, request } = historyClient(read);
  const { host } = createRunHost(
    client,
    catalog ? { sessionKey: "catalog:codex:local:thread" } : {},
  );
  const injector = createPageInjector();
  const onRetired = vi.fn();
  const older = injector.runInContext(() => {
    trackChatRunFields(host);
    trackChatHistoryFields(host);
    return createOlderHistory({ paneId: "pane", host, catalog, onRetired });
  });
  if (!catalog) {
    await loadChatHistory(host, { deferBranches: true });
  }
  const cursors = () =>
    request.mock.calls.map(([, params]) => (params as { cursor?: string }).cursor);
  return { host, injector, older, request, onRetired, cursors };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("prepends the page before the admitted boundary and keeps the held rows", async () => {
  const { host, older, request } = await setup(({ cursor }) =>
    cursor === "older-A" ? historyPage([1, 2]) : historyTail([3, 4], "older-A", 4),
  );
  const held = [...host.chatMessages];
  expect(older.hasOlder()).toBe(true);

  const loading = older.load();
  expect(older.loading()).toBe(true);
  expect(await loading).toBe(true);

  expect(request.mock.calls[1]?.[1]).toMatchObject({ cursor: "older-A", limit: 1000 });
  expect(sequences(host.chatMessages)).toEqual([1, 2, 3, 4]);
  expect(host.chatMessages.slice(-2)).toEqual(held);
  expect([older.loading(), older.hasOlder(), older.autoLoadBlocked()]).toEqual([
    false,
    false,
    false,
  ]);
  expect(
    readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey: host.sessionKey })
      ?.messages,
  ).toEqual(host.chatMessages);
});

it("crosses an overlap-only page in the same reader action", async () => {
  const { host, older, cursors } = await setup(({ cursor }) => {
    if (cursor === "older-A") {
      return historyPage([3], { olderCursor: "older-B" });
    }
    return cursor === "older-B" ? historyPage([1, 2]) : historyTail([3, 4], "older-A", 4);
  });
  await older.load();
  expect(cursors().slice(1)).toEqual(["older-A", "older-B"]);
  expect(sequences(host.chatMessages)).toEqual([1, 2, 3, 4]);
});

it("keeps the oldest edge across a staged page and a newer tail", async () => {
  let refreshed = false;
  const { host, older, cursors } = await setup(({ cursor }) => {
    if (cursor === "older-A") {
      return historyPage([3, 4], { olderCursor: "older-B" });
    }
    if (cursor === "older-B") {
      return historyPage([1, 2]);
    }
    return refreshed
      ? historyTail([7, 8, 9], "tail-edge", 9)
      : historyTail([5, 6, 7, 8], "older-A", 8);
  });
  await older.load();
  await vi.waitFor(() => expect(cursors()).toContain("older-B"));
  refreshed = true;
  await loadChatHistory(host, { deferBranches: true });
  await older.load();
  expect(sequences(host.chatMessages)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(cursors()).not.toContain("tail-edge");
});

it("reloads the window when the gateway reset it", async () => {
  let tails = 0;
  const { host, older } = await setup(({ cursor }) => {
    if (cursor) {
      return { messages: [], windowReset: true };
    }
    return ++tails === 1 ? historyTail([3, 4], "older-A", 4) : historyPage([7, 8]);
  });
  expect(await older.load()).toBe(true);
  expect(sequences(host.chatMessages)).toEqual([7, 8]);
});

it("reports a failed page, blocks automatic loading and recovers on the next request", async () => {
  let fail = true;
  const { host, older } = await setup(({ cursor }) => {
    if (!cursor) {
      return historyTail([3, 4], "older-A", 4);
    }
    if (fail) {
      throw new GatewayRequestError({ code: "INVALID_REQUEST", message: "bad cursor" });
    }
    return historyPage([1, 2]);
  });
  expect(await older.load()).toBe(false);
  expect(older.error()).toMatchObject({ retryMessage: false });
  expect(older.error()?.message).toContain("bad cursor");
  expect(older.autoLoadBlocked()).toBe(true);
  expect(sequences(host.chatMessages)).toEqual([3, 4]);

  fail = false;
  older.allowAutoLoad();
  expect(await older.load()).toBe(true);
  expect(older.error()).toBeNull();
});

it("shares one running read and drops its result once the conversation changed", async () => {
  const page = Promise.withResolvers<unknown>();
  const { host, older, cursors } = await setup(({ cursor }) =>
    cursor ? page.promise : historyTail([3, 4], "older-A", 4),
  );
  const loads = [older.load(), older.load(), older.loadForNavigation()];
  await vi.waitFor(() => expect(cursors()).toEqual([undefined, "older-A"]));
  host.sessionKey = "agent:main:other";
  page.resolve(historyPage([1, 2]));
  expect(await Promise.all(loads)).toEqual([false, false, false]);
  expect(sequences(host.chatMessages)).toEqual([3, 4]);
  expect(older.error()).toBeNull();
});

it("tells the reader when a history change interrupts the read", async () => {
  const { host, older, onRetired } = await setup(({ cursor }) =>
    cursor ? new Promise(() => undefined) : historyTail([3, 4], "older-A", 4),
  );
  const loading = older.load();
  chatHistoryRequests(host).retireOlderPages?.();
  expect(await loading).toBe(false);
  expect(older.error()?.retryMessage).toBe(true);
  expect(older.loading()).toBe(false);
  expect(onRetired).toHaveBeenCalledOnce();
  older.reset();
  expect([older.error(), older.autoLoadBlocked()]).toEqual([null, false]);
});

it("releases a slow compact fill so the reader can start over", async () => {
  let reads = 0;
  const { host, older, request } = await setup(({ cursor }) => {
    if (!cursor) {
      return historyTail([3, 4], "older-A", 4);
    }
    return ++reads === 1 ? new Promise(() => undefined) : historyPage([1, 2]);
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const fill = older.load({ readerIntent: false, compactFill: true });
  const search = older.loadForSearch();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(await search).toBe(false);
  expect(older.loading()).toBe(false);
  expect(older.error()?.retryMessage).toBe(true);
  expect(request.mock.calls[1]?.[1]).toMatchObject({ limit: 16, toolResultMaxChars: 512 });
  vi.useRealTimers();

  expect(await older.load()).toBe(true);
  expect(await fill).toBe(false);
  expect(sequences(host.chatMessages)).toEqual([1, 2, 3, 4]);
  expect(older.error()).toBeNull();
});

it("reads catalog transcripts through the pane's loader", async () => {
  const history = {
    catalogMessages: [{ role: "user", content: "newest", timestamp: 2 }] as unknown[],
    catalogCursor: "older" as string | undefined,
    catalogLoading: false,
  };
  const loadPage = vi.fn(async () => {
    history.catalogMessages = [
      { role: "user", content: "oldest", timestamp: 1 },
      ...history.catalogMessages,
    ];
    history.catalogCursor = undefined;
    return true;
  });
  const { older, request } = await setup(() => undefined, { history, loadPage });
  expect(await older.load()).toBe(true);
  expect(loadPage).toHaveBeenCalledOnce();
  expect(request).not.toHaveBeenCalled();
});

it("stops with the pane", async () => {
  const page = Promise.withResolvers<unknown>();
  const { host, injector, older } = await setup(({ cursor }) =>
    cursor ? page.promise : historyTail([3, 4], "older-A", 4),
  );
  const loading = older.load();
  injector.destroy();
  page.resolve(historyPage([1, 2]));
  expect(await loading).toBe(false);
  expect(sequences(host.chatMessages)).toEqual([3, 4]);
  expect(await older.load()).toBe(false);
});
