import type { ChatQueueItem } from "@ui/lib/chat/chat-types.ts";
import { listStoredChatOutboxes } from "@ui/lib/chat/outbox-store-projection.ts";
import {
  captureChatOutboxAdmission,
  storageTargetForComposer,
  subscribeStoredChatOutboxChanges,
} from "@ui/lib/chat/outbox-store.ts";
import { loadChatHistory } from "@ui/pages/chat/chat-history.ts";
import { chatOutboxOwner } from "@ui/pages/chat/chat-outbox-owner.ts";
import {
  applyChatPendingInputs,
  clearChatPendingInputs,
  readChatInputRunIds,
} from "@ui/pages/chat/chat-pending-inputs.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { accountClient, memoryStorage } from "./testing/chat-send-host";
import { createEngineFixture, type EngineFixture } from "./testing/engine-fixture";

type InputPage = NonNullable<Parameters<typeof applyChatPendingInputs>[1]>;
type PageItem = InputPage["items"][number];
type Params = Record<string, unknown>;

const sessionKey = "agent:main:accepted-inputs";
const sessionId = "accepted-input-session";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  return () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  };
});

function open(
  responses: Record<string, (params: Params) => unknown>,
  fields: Partial<EngineFixture["host"]> = {},
) {
  const pane = createEngineFixture({
    respond: (method, params) => responses[method]?.(params) ?? {},
    fields: { sessionKey, currentSessionId: sessionId, ...fields },
  });
  vi.spyOn(pane.host.sessions, "reconcileMutation").mockResolvedValue({ status: "refreshed" });
  vi.spyOn(pane.host.sessions, "listBranches").mockResolvedValue([]);
  onTestFinished(() => pane.host.sessions.dispose());
  return pane;
}

const rows = ({ outbox }: EngineFixture) => outbox.display().rows.map(({ text }) => text);
const calls = ({ request }: EngineFixture, method: string) =>
  request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
const storedIds = ({ host }: EngineFixture) =>
  listStoredChatOutboxes(host).flatMap(({ queue }) => queue.map(({ id }) => id));

const cancelled = (id: string, content = id, acceptedAt = 100): PageItem => ({
  id,
  runId: `${id}-run`,
  acceptedAt,
  state: "cancelled",
  message: { role: "user", content, timestamp: acceptedAt },
});
const waiting = (id: string, acceptedAt: number, runId = id) => ({
  id,
  runId,
  acceptedAt,
  state: "queued" as const,
  queued: true as const,
  message: { role: "user", content: id },
});

function admit({ host }: EngineFixture, item: Partial<ChatQueueItem> & { id: string }) {
  const key = item.sessionKey ?? sessionKey;
  expect(
    chatOutboxOwner(host).admit(host, captureChatOutboxAdmission(host, key, "main"), {
      text: item.id,
      createdAt: 1,
      sendRunId: item.id,
      sessionKey: key,
      ...item,
    }),
  ).toBe("admitted");
}

describe("dismissing", () => {
  const page: InputPage = { total: 2, items: [cancelled("first"), cancelled("second")] };
  const dismissed = (...ids: string[]) => ({
    dismissedIds: ids,
    runIds: ids.map((id) => `${id}-run`),
    missingIds: [],
  });
  const shown = ({ outbox }: EngineFixture) => outbox.display().inputs.map(({ id }) => id);

  function withPage(dismiss: (params: Params) => unknown) {
    const pane = open({
      "chat.pendingInputs.dismiss": dismiss,
      "chat.history": () => ({ sessionId, pendingInputs: page }),
    });
    applyChatPendingInputs(pane.host, page);
    return pane;
  }

  it("hides a row at once and keeps it hidden after the Gateway confirms", async () => {
    const reply = Promise.withResolvers<unknown>();
    const pane = withPage(() => reply.promise);
    expect(shown(pane)).toEqual(["first", "second"]);
    pane.actions.dismissPendingInput("first");
    expect(shown(pane)).toEqual(["second"]);
    await vi.waitFor(() =>
      expect(calls(pane, "chat.pendingInputs.dismiss")).toEqual([
        { sessionKey, agentId: "main", sessionId, inputIds: ["first"] },
      ]),
    );
    reply.resolve(dismissed("first"));
    await vi.waitFor(() => expect(calls(pane, "chat.history")).not.toEqual([]));
    applyChatPendingInputs(pane.host, page);
    expect(shown(pane)).toEqual(["second"]);
  });

  it("restores only the row whose dismissal failed", async () => {
    const replies = {
      first: Promise.withResolvers<unknown>(),
      second: Promise.withResolvers<unknown>(),
    };
    const pane = withPage(({ inputIds }) =>
      Array.isArray(inputIds) && inputIds[0] === "first"
        ? replies.first.promise
        : replies.second.promise,
    );
    pane.actions.dismissPendingInput("first");
    pane.actions.dismissPendingInput("second");
    expect(shown(pane)).toEqual([]);
    await vi.waitFor(() => expect(calls(pane, "chat.pendingInputs.dismiss")).toHaveLength(2));
    replies.first.reject(new Error("Dismissal failed"));
    await vi.waitFor(() => expect(shown(pane)).toEqual(["first"]));
    expect(pane.outbox.pendingInputs()?.error ?? pane.host.chatError).toContain("Dismissal failed");
    replies.second.resolve(dismissed("second"));
    await vi.waitFor(() => expect(calls(pane, "chat.history")).not.toEqual([]));
    expect(shown(pane)).toEqual(["first"]);
  });

  it("does not retire the outbox of a replacement connection", async () => {
    const reply = Promise.withResolvers<unknown>();
    const pane = withPage(() => reply.promise);
    admit(pane, { id: "replacement-copy", sendRunId: "first-run" });
    pane.actions.dismissPendingInput("first");
    await vi.waitFor(() => expect(calls(pane, "chat.pendingInputs.dismiss")).toHaveLength(1));
    pane.host.client = accountClient(pane.request);
    reply.resolve(dismissed("first"));
    await vi.waitFor(() => expect(pane.host.chatPendingInputs?.dismissing?.size).toBe(0));
    expect(storedIds(pane)).toEqual(["replacement-copy"]);
  });

  it("sends nothing after the connection changes while the action loads", async () => {
    const pane = withPage(() => dismissed("first"));
    pane.actions.dismissPendingInput("first");
    pane.host.client = accountClient(pane.request);
    await vi.waitFor(() => expect(pane.host.chatPendingInputs?.dismissing?.size).toBe(0));
    expect(calls(pane, "chat.pendingInputs.dismiss")).toEqual([]);
    applyChatPendingInputs(pane.host, page);
    expect(shown(pane)).toEqual(["first", "second"]);
  });

  it("does not resend a copy that another client dismissed", async () => {
    const pane = open({
      "chat.history": () => ({
        sessionId,
        messages: [],
        pendingInputs: {
          total: 1,
          items: [
            {
              ...cancelled("first"),
              message: { role: "user", content: [], display: false, timestamp: 100 },
            },
          ],
        },
        inputReceipts: [{ runId: "first-run", state: "pending", cancelled: true }],
        sessionInfo: { key: sessionKey, sessionId, status: "done", hasActiveRun: false },
      }),
    });
    admit(pane, {
      id: "stale-copy",
      sendRunId: "first-run",
      sessionId,
      sendAttempts: 1,
      sendState: "waiting-reconnect",
    });
    await loadChatHistory(pane.host);
    await resumeStoredChatOutboxes(pane.host);
    expect(listStoredChatOutboxes(pane.host)).toEqual([]);
    expect(pane.sent()).toEqual([]);
  });

  it.each([
    { navigate: false, replacement: false },
    { navigate: false, replacement: true },
    { navigate: true, replacement: false },
    { navigate: true, replacement: true },
  ])(
    "retires the copy at its stored address (navigate: $navigate, replacement: $replacement)",
    async ({ navigate, replacement }) => {
      const route = "agent:main:matrix:direct:alice:thread:$Ab";
      const reply = Promise.withResolvers<unknown>();
      const pane = open(
        {
          "chat.pendingInputs.dismiss": () => reply.promise,
          "chat.history": () => ({ sessionId, pendingInputs: { total: 0, items: [] } }),
        },
        { sessionKey: route },
      );
      applyChatPendingInputs(pane.host, page);
      admit(pane, {
        id: "copy",
        sendRunId: "first-run",
        sessionKey: route,
        routingSessionKey: route,
        sessionId: replacement ? "replacement-physical" : sessionId,
        sendState: "waiting-reconnect",
        sendAttempts: 1,
      });
      expect(listStoredChatOutboxes(pane.host)[0]?.sessionKey).toBe(route.toLowerCase());
      pane.actions.dismissPendingInput("first");
      await vi.waitFor(() =>
        expect(calls(pane, "chat.pendingInputs.dismiss")).toEqual([
          { sessionKey: route, agentId: "main", sessionId, inputIds: ["first"] },
        ]),
      );
      if (navigate) {
        pane.host.sessionKey = "agent:main:matrix:direct:alice:thread:$ab";
        pane.host.currentSessionId = "selected-other-physical";
      }
      reply.resolve(dismissed("first"));
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(storedIds(pane)).toEqual(replacement ? ["copy"] : []);
    },
  );

  it.each(["read", "write"])(
    "reports a storage failure after the Gateway accepted the dismissal (%s)",
    async (failure) => {
      const reply = Promise.withResolvers<unknown>();
      const pane = withPage(() => reply.promise);
      admit(pane, { id: "copy", sendRunId: "first-run" });
      pane.actions.dismissPendingInput("first");
      await vi.waitFor(() => expect(calls(pane, "chat.pendingInputs.dismiss")).toHaveLength(1));
      const { key } = storageTargetForComposer(pane.host);
      const unlessOutbox = <Result>(target: string, run: () => Result) => {
        if (target === key) {
          throw new Error("Storage unavailable");
        }
        return run();
      };
      const { getItem, setItem, removeItem } = { ...sessionStorage };
      const failing =
        failure === "read"
          ? [
              vi
                .spyOn(sessionStorage, "getItem")
                .mockImplementation((target) => unlessOutbox(target, () => getItem(target))),
            ]
          : [
              vi
                .spyOn(sessionStorage, "setItem")
                .mockImplementation((target, value) =>
                  unlessOutbox(target, () => setItem(target, value)),
                ),
              vi
                .spyOn(sessionStorage, "removeItem")
                .mockImplementation((target) => unlessOutbox(target, () => removeItem(target))),
            ];
      onTestFinished(subscribeStoredChatOutboxChanges(() => undefined));
      if (failure === "read") {
        const event = new StorageEvent("storage", { key });
        Object.defineProperty(event, "storageArea", { value: sessionStorage });
        window.dispatchEvent(event);
      }
      reply.resolve(dismissed("first"));
      await vi.waitFor(() => expect(pane.host.chatError).toContain("Dismissed on the Gateway"));
      expect(pane.host.chatError).toContain("Reload, then review your saved messages");
      expect(shown(pane)).toEqual(["second"]);
      failing.forEach((spy) => spy.mockRestore());
      expect(storedIds(pane)).toEqual(["copy"]);
    },
  );
});

describe("queue rows that the Gateway holds", () => {
  it("asks the Gateway to cancel or steer a waiting row", async () => {
    const pane = open(
      { "chat.abort": () => ({ ok: true, aborted: true, runIds: ["steer"] }) },
      { chatRunId: "active-run" },
    );
    applyChatPendingInputs(pane.host, {
      items: [waiting("steer", 1), waiting("cancel", 2)],
      total: 2,
      queuedCount: 2,
    });
    expect(rows(pane)).toEqual(["steer", "cancel"]);
    pane.actions.queue.steer("pending-input:steer");
    expect(rows(pane)).toEqual(["cancel"]);
    await vi.waitFor(() =>
      expect(calls(pane, "chat.steerNow")).toEqual([
        { sessionKey, agentId: "main", sessionId, runId: "steer", retryQueued: true },
      ]),
    );
    pane.actions.queue.remove("pending-input:cancel");
    expect(pane.outbox.display().rows).toMatchObject([{ removing: true }]);
    await vi.waitFor(() =>
      expect(calls(pane, "chat.abort")).toEqual([
        expect.objectContaining({ sessionKey, runId: "cancel", discardPendingInput: true }),
      ]),
    );
  });

  it("copies the original text of a revoked row and removes it", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const original = "Original input, not its preview. ".repeat(500);
    const pane = open({
      "chat.pendingInputs.own": ({ inputId }) =>
        inputId ? { text: original } : { pendingInputs: { items: [], total: 0 } },
    });
    applyChatPendingInputs(pane.host, {
      items: [{ ...cancelled("revoked", "Preview"), endCause: "revoked" }],
      total: 1,
    });
    expect(pane.outbox.display().rows).toMatchObject([
      { id: "pending-input:revoked", text: "Preview", cancelled: true },
    ]);
    pane.actions.queue.copy("a-local-row");
    pane.actions.queue.copy("pending-input:revoked");
    await vi.waitFor(() => expect(writeText.mock.calls).toEqual([[original]]));
    pane.actions.queue.remove("pending-input:revoked");
    await vi.waitFor(() => expect(pane.outbox.pendingInputs()?.page.items).toEqual([]));
    expect(rows(pane)).toEqual([]);
    expect(calls(pane, "chat.pendingInputs.own")).toEqual([
      { sessionKey, agentId: "main", inputId: "revoked" },
      { sessionKey, agentId: "main", inputIds: ["revoked"] },
    ]);
  });
});

describe("paging", () => {
  const input = cancelled("input", "Keep my accepted input");
  const latest: InputPage = { items: [input], total: 2, nextBefore: 2 };

  function expectPage({ outbox }: EngineFixture, page: InputPage, before?: number) {
    expect(outbox.pendingInputs()).toMatchObject({ page, loading: false });
    expect(outbox.pendingInputs()?.before).toBe(before);
  }

  it("shows earlier input and returns to the latest", async () => {
    const earlier: InputPage = { items: [cancelled("older")], total: 2 };
    const pane = open({
      "chat.history": ({ pendingBefore }) => ({
        sessionId,
        pendingInputs: pendingBefore === 2 ? earlier : latest,
      }),
    });
    applyChatPendingInputs(pane.host, latest);
    pane.actions.showPendingInputs("earlier");
    expect(pane.outbox.pendingInputs()?.loading).toBe(true);
    await vi.waitFor(() => expectPage(pane, earlier, 2));
    pane.actions.showPendingInputs("earlier");
    expect(calls(pane, "chat.history")).toHaveLength(1);
    pane.actions.showPendingInputs("latest");
    await vi.waitFor(() => expectPage(pane, latest));
  });

  it("keeps the page and reports a failed navigation without retrying", async () => {
    const earlier: InputPage = { items: [input], total: 2 };
    const reply = Promise.withResolvers<unknown>();
    const pane = open({
      "chat.history": ({ pendingBefore }) =>
        pendingBefore === 2 ? { sessionId, pendingInputs: earlier } : reply.promise,
    });
    applyChatPendingInputs(pane.host, latest);
    pane.actions.showPendingInputs("earlier");
    await vi.waitFor(() => expectPage(pane, earlier, 2));
    pane.actions.showPendingInputs("latest");
    applyChatPendingInputs(pane.host, latest);
    reply.reject(new Error("Could not load latest messages"));
    await vi.waitFor(() =>
      expect(pane.outbox.pendingInputs()?.error).toContain("Could not load latest messages"),
    );
    expectPage(pane, earlier, 2);
    expect(calls(pane, "chat.history")).toHaveLength(2);
  });

  it.each(["session", "connection", "source"])(
    "ignores a page that arrives after the %s changed",
    async (change) => {
      const reply = Promise.withResolvers<unknown>();
      const pane = open({ "chat.history": () => reply.promise });
      const { host } = pane;
      const messages = [{ role: "user", content: "Canonical history" }];
      host.chatMessages = messages;
      applyChatPendingInputs(host, latest);
      pane.actions.showPendingInputs("earlier");
      await vi.waitFor(() => expect(calls(pane, "chat.history")).toHaveLength(1));
      if (change === "session") {
        host.currentSessionId = "replacement-session";
      } else if (change === "connection") {
        applyChatPendingInputs(host, latest);
        host.connectionEpoch = (host.connectionEpoch ?? 0) + 1;
      } else {
        clearChatPendingInputs(host);
        applyChatPendingInputs(host, latest);
      }
      reply.resolve({
        sessionId,
        pendingInputs: { items: [], total: change === "session" ? 2 : 0 },
      });
      await new Promise((resolve) => setTimeout(resolve, 5));
      expect(host.chatMessages).toBe(messages);
      if (change === "session") {
        expect(pane.outbox.pendingInputs()).toBeUndefined();
      } else {
        expect(pane.outbox.pendingInputs()?.page).toEqual(latest);
        expect(pane.outbox.pendingInputs()?.before).toBeUndefined();
      }
      expect(calls(pane, "chat.history")).toHaveLength(1);
    },
  );

  it.each(["refresh-first", "latest-first"])(
    "lets the latest page replace a background refresh (%s)",
    async (order) => {
      const refresh = Promise.withResolvers<unknown>();
      const reply = Promise.withResolvers<unknown>();
      const earlier: InputPage = { items: [input], total: 2 };
      const empty: InputPage = { items: [], total: 0 };
      let earlierReads = 0;
      const pane = open({
        "chat.history": ({ pendingBefore }) =>
          pendingBefore === 2
            ? ++earlierReads === 1
              ? { sessionId, pendingInputs: earlier }
              : refresh.promise
            : reply.promise,
      });
      admit(pane, {
        id: "retained-source",
        sendRunId: input.runId,
        sessionId,
        sendAttempts: 1,
        sendState: "waiting-reconnect",
      });
      applyChatPendingInputs(pane.host, latest);
      pane.actions.showPendingInputs("earlier");
      await vi.waitFor(() => expectPage(pane, earlier, 2));
      expect(rows(pane)).toEqual([]);
      for (let index = 0; index < 3; index++) {
        applyChatPendingInputs(pane.host, empty);
      }
      await vi.waitFor(() => expect(earlierReads).toBe(2));
      expectPage(pane, earlier, 2);
      pane.actions.showPendingInputs("latest");
      const settleRefresh = async () => {
        refresh.resolve({ sessionId, pendingInputs: { items: [input], total: 1 } });
        await new Promise((resolve) => setTimeout(resolve, 0));
      };
      if (order === "refresh-first") {
        await settleRefresh();
        expect(pane.outbox.pendingInputs()?.loading).toBe(true);
      }
      reply.resolve({ sessionId, pendingInputs: empty });
      await vi.waitFor(() => expectPage(pane, empty));
      if (order === "latest-first") {
        await settleRefresh();
      }
      expectPage(pane, empty);
      expect(rows(pane)).toEqual([]);
      expect(earlierReads).toBe(2);
    },
  );

  it("finds the whole queue without changing the page and keeps it until an exact receipt", async () => {
    let queued = true;
    const newestPage: InputPage = {
      items: [waiting("new", 2)],
      total: 21,
      nextBefore: 21,
      queuedCount: 2,
    };
    const pane = open({
      "chat.history": ({ pendingBefore, inputRunIds }) => ({
        sessionId,
        messages: [],
        pendingInputs:
          pendingBefore === 21
            ? { items: [waiting("old", 1)], total: 21, queuedCount: 2 }
            : newestPage,
        inputReceipts: Array.isArray(inputRunIds)
          ? inputRunIds.map((runId: unknown) => ({
              runId,
              state: "pending",
              ...(runId !== "old" || queued ? { queued: true } : {}),
            }))
          : undefined,
      }),
    });
    const { host } = pane;
    applyChatPendingInputs(host, { items: [], total: 0 });
    pane.actions.showPendingInputs("latest");
    await vi.waitFor(() => expect(rows(pane)).toEqual(["old", "new"]));
    expectPage(pane, newestPage);
    expect(calls(pane, "chat.history")).toHaveLength(2);
    applyChatPendingInputs(host, newestPage);
    expect(readChatInputRunIds(host)).toContain("old");
    await loadChatHistory(host);
    expect(rows(pane)).toEqual(["old", "new"]);
    queued = false;
    newestPage.queuedCount = 1;
    await loadChatHistory(host);
    expect(rows(pane)).toEqual(["new"]);
    expect(readChatInputRunIds(host)).not.toContain("old");
  });

  it.each(["empty queue", "complete page", "partial page with receipts"] as const)(
    "drops rows the Gateway consumed outside the page (%s)",
    async (source) => {
      const partial = source === "partial page with receipts";
      const [consumed, retained, replacement] = [
        waiting("consumed", 1),
        waiting("retained", 2),
        waiting("replacement", 3),
      ];
      const history: { pendingInputs: InputPage; inputReceipts?: unknown } = {
        pendingInputs: { items: [consumed!, retained!], total: 2, queuedCount: 2 },
      };
      const pane = open({
        "chat.history": () => ({
          sessionId,
          messages: [{ role: "assistant", content: "Recent activity only" }],
          ...history,
        }),
      });
      await loadChatHistory(pane.host);
      expect(rows(pane)).toEqual(["consumed", "retained"]);
      history.pendingInputs = { items: [], total: 21, nextBefore: 21, queuedCount: 2 };
      await loadChatHistory(pane.host);
      expect(rows(pane)).toEqual(["consumed", "retained"]);

      history.pendingInputs =
        source === "empty queue"
          ? { items: [], total: 21, nextBefore: 21, queuedCount: 0 }
          : {
              items: [replacement!],
              total: partial ? 21 : 1,
              queuedCount: partial ? 2 : 1,
              ...(partial ? { nextBefore: 21 } : {}),
            };
      if (partial) {
        history.inputReceipts = [{ runId: "retained", state: "pending", queued: true }];
      }
      await loadChatHistory(pane.host);
      expect(rows(pane)).toEqual(
        source === "empty queue" ? [] : [...(partial ? ["retained"] : []), "replacement"],
      );
      expect(readChatInputRunIds(pane.host)).not.toContain("consumed");
      expect(pane.sent()).toEqual([]);
    },
  );

  it("checks a long queue over several receipt batches without reordering it", async () => {
    const inputs = Array.from({ length: 51 }, (_, index) => waiting(`queued-${index}`, index));
    const pane = open({
      "chat.history": ({ inputRunIds }) => ({
        sessionId,
        messages: [],
        pendingInputs: { items: [], total: 71, nextBefore: 21 },
        inputReceipts: Array.isArray(inputRunIds)
          ? inputRunIds.map((runId: unknown) =>
              runId === "browser-input"
                ? { runId, state: "consumed", consumedByEventId: "browser-result" }
                : {
                    runId,
                    state: "pending",
                    ...(runId === "queued-50" ? {} : { queued: true }),
                  },
            )
          : undefined,
      }),
    });
    admit(pane, {
      id: "browser-input",
      sessionId,
      sendAttempts: 1,
      sendState: "waiting-reconnect",
    });
    for (let offset = 0; offset < inputs.length; offset += 20) {
      applyChatPendingInputs(pane.host, { items: inputs.slice(offset, offset + 20), total: 71 });
    }
    const names = inputs.map(({ id }) => id);
    await loadChatHistory(pane.host);
    expect(rows(pane).slice(0, inputs.length)).toEqual(names);
    await loadChatHistory(pane.host);
    expect(rows(pane)).toEqual(names.slice(0, 50));
    expect(pane.host.chatQueue).toEqual([]);
  });

  it.each([false, true])(
    "keeps newer queue state when an older page arrives late (replacement: %s)",
    async (replacement) => {
      const consumed = waiting("consumed", 1);
      const reply = Promise.withResolvers<unknown>();
      const pane = open({ "chat.history": () => reply.promise });
      const { host } = pane;
      applyChatPendingInputs(host, { items: [consumed], total: 1, queuedCount: 1 });
      applyChatPendingInputs(host, { items: [input], total: 21, nextBefore: 21, queuedCount: 1 });
      pane.actions.showPendingInputs("earlier");
      await vi.waitFor(() =>
        expect(calls(pane, "chat.history")).toMatchObject([{ pendingBefore: 21 }]),
      );
      const expected = replacement ? ["retained"] : [];
      applyChatPendingInputs(
        host,
        {
          items: replacement ? [waiting("retained", 22)] : [],
          total: 20,
          queuedCount: expected.length,
        },
        {
          receipts: [{ runId: "consumed", state: "consumed", consumedByEventId: "older-event" }],
          queriedRunIds: ["consumed"],
        },
      );
      expect(rows(pane)).toEqual(expected);
      reply.resolve({
        sessionId,
        pendingInputs: { items: [consumed], total: 21, queuedCount: 1 },
      });
      await vi.waitFor(() => expect(pane.outbox.pendingInputs()?.before).toBe(21));
      expect(rows(pane)).toEqual(expected);
    },
  );
});
