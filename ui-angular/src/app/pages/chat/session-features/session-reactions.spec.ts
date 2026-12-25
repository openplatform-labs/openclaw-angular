import type { MessageReactionSummary } from "@openclaw/gateway-protocol";
import { cacheChatSessionSnapshot } from "@ui/pages/chat/session-message-cache.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  saved,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
} from "../live-events/testing/live-chat-fixture";
import { toastRecorder } from "../composer-state/testing/composer-page";
import { createPaneDouble, SELF, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const MESSAGE = "entry-1";
const peer: MessageReactionSummary[] = [
  { emoji: "👍", count: 1, identities: [{ id: "riley", label: "Riley" }] },
];
const own: MessageReactionSummary[] = [
  { emoji: "🎉", count: 1, identities: [{ id: "self", label: "Self" }] },
];

async function start(init: PaneDoubleInit = {}) {
  const pane = createPaneDouble({
    rows: [sessionRow({ sharingRole: "owner", visibility: "shared" })],
    methods: ["session.reactions.list", "session.reactions.set"],
    snapshot: { selfUser: SELF },
    ...init,
    handlers: {
      "session.reactions.list": () => ({ sessionId: SESSION_ID, reactions: { [MESSAGE]: peer } }),
      ...init.handlers,
    },
  });
  await vi.waitFor(() => expect(pane.features.canReactToCurrentSession()).toBe(true));
  pane.features.hydrate();
  return pane;
}
const shown = (pane: Awaited<ReturnType<typeof start>>) => pane.features.reactions().get(MESSAGE);
const event = (reactions: MessageReactionSummary[], more: Record<string, unknown> = {}) => ({
  sessionKey: SESSION_KEY,
  sessionId: SESSION_ID,
  agentId: "main",
  messageId: MESSAGE,
  emoji: "👍",
  action: "added",
  actor: { type: "human", id: "riley", label: "Riley" },
  reactions,
  ...more,
});

describe("reactions", () => {
  it("reads them once for each connection", async () => {
    const pane = await start();
    await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
    pane.features.syncSessionReactions();
    pane.features.inputsChanged({
      sessionKey: true,
      draft: false,
      catalogProfileRelation: false,
      inputRegion: false,
      routeResolutionPending: false,
      focusComposer: false,
    });
    expect(pane.calls("session.reactions.list")).toHaveLength(1);
    pane.disconnect();
    expect(shown(pane)).toEqual(peer);
    expect(pane.features.canReactToCurrentSession()).toBe(true);
    pane.reconnect();
    pane.features.hydrate();
    await vi.waitFor(() => expect(pane.calls("session.reactions.list")).toHaveLength(2));
  });

  it("shows a reaction at once and takes it back when the gateway refuses", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = await start({ handlers: { "session.reactions.set": () => answer.promise } });
    await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
    pane.features.handleMessageReaction(MESSAGE, "🎉", false);
    expect(shown(pane)).toEqual([...peer, ...own]);
    expect(pane.calls("session.reactions.set")[0]?.[1]).toMatchObject({
      sessionKey: SESSION_KEY,
      messageId: MESSAGE,
      emoji: "🎉",
      remove: false,
    });
    answer.reject(new Error("reaction denied"));
    await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
    expect(pane.host.chatError).toBe("reaction denied");
  });

  it("prefers an event that is newer than the answer", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = await start({ handlers: { "session.reactions.set": () => answer.promise } });
    await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
    pane.features.handleMessageReaction(MESSAGE, "🎉", false);
    const both = [...peer, ...own];
    pane.emit("session.reaction", event(both));
    answer.resolve({ messageId: MESSAGE, reactions: own });
    await vi.waitFor(() => expect(shown(pane)).toEqual(both));
    pane.emit("session.reaction", event([], { sessionId: "another" }));
    expect(shown(pane)).toEqual(both);
  });

  it("keeps a reaction made offline and sends it later", async () => {
    const pane = await start({
      handlers: { "session.reactions.set": () => ({ messageId: MESSAGE, reactions: own }) },
    });
    await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
    pane.disconnect();
    pane.features.handleMessageReaction(MESSAGE, "🎉", false);
    expect(shown(pane)).toEqual([...peer, ...own]);
    expect(pane.calls("session.reactions.set")).toHaveLength(0);
    expect(pane.deferred).toHaveLength(1);
    pane.reconnect();
    await pane.deferred[0]?.run(pane.client);
    expect(pane.calls("session.reactions.set")).toHaveLength(1);
    await vi.waitFor(() => expect(shown(pane)).toEqual(own));
  });

  it("takes back an offline reaction that is discarded", async () => {
    const pane = await start();
    await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
    pane.disconnect();
    pane.features.handleMessageReaction(MESSAGE, "🎉", false);
    expect(shown(pane)).toEqual([...peer, ...own]);
    pane.deferred[0]?.discard?.();
    expect(shown(pane)).toEqual(peer);
  });

  // From ui/src/pages/chat/chat-pane-reactions.test.ts
  it.each(["same", "replacement client", "replacement scope"] as const)(
    "%s: reports the failure of an offline reaction after the pane closed only to its account",
    async (owner) => {
      const answer = Promise.withResolvers<unknown>();
      const pane = await start({ handlers: { "session.reactions.set": () => answer.promise } });
      const toasts = toastRecorder();
      await vi.waitFor(() => expect(shown(pane)).toEqual(peer));
      pane.disconnect();
      pane.features.handleMessageReaction(MESSAGE, "🎉", false);
      pane.alive.value = false;
      pane.close();
      pane.reconnect();
      const replay = pane.deferred[0]?.run(pane.client);
      if (owner === "replacement client") {
        pane.reconnect({ client: pane.createClient() });
      } else if (owner === "replacement scope") {
        Object.assign(pane.client, { recoveryScope: "another-account" });
      }
      answer.reject(new Error("reaction denied"));
      await replay;
      expect(toasts().map(({ severity, message }) => ({ severity, message }))).toEqual(
        owner === "same" ? [{ severity: "error", message: "reaction denied" }] : [],
      );
      expect(pane.host.chatError).toBeNull();
      expect(shown(pane)).toBeUndefined();
    },
  );

  it("starts with the cached reactions and ignores the answer for a replaced session", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = await start({ handlers: { "session.reactions.list": () => answer.promise } });
    await vi.waitFor(() => expect(pane.calls("session.reactions.list")).toHaveLength(1));
    cacheChatSessionSnapshot(
      pane.host.chatMessagesBySession,
      pane.host,
      { sessionKey: SESSION_KEY },
      {
        messages: [saved("user", "Question", 1)],
        sessionId: SESSION_ID,
        messageReactions: { [MESSAGE]: peer },
        pagination: { hasMore: false },
      },
    );
    pane.features.syncSessionReactions();
    expect(shown(pane)).toEqual(peer);

    const successor = sessionRow({ sessionId: "session-2", sharingRole: "owner" });
    const list = pane.host.sessionsResult;
    pane.host.sessionsResult = list && { ...list, sessions: [successor] };
    pane.host.currentSessionId = "session-2";
    pane.features.syncSessionReactions();
    expect(shown(pane)).toBeUndefined();
    answer.resolve({ sessionId: SESSION_ID, reactions: { [MESSAGE]: own } });
    await vi.dynamicImportSettled();
    expect(shown(pane)).toBeUndefined();
  });
});
