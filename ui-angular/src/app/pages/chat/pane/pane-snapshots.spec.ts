import type { AgentsListResult } from "@ui/api/types.ts";
import { chatHistoryRequests } from "@ui/pages/chat/chat-history-state.ts";
import {
  readChatSessionSnapshot,
  resolveChatSnapshotKey,
  type ChatSessionSnapshot,
} from "@ui/pages/chat/session-message-cache.ts";
import { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { saved } from "../live-events/testing/live-chat-fixture";
import { SESSION_METHODS } from "../run-engine/testing/chat-run-host";
import { memoryStorage } from "../send-engine/testing/chat-send-host";
import { createChatPaneApplication, settle } from "./testing/pane-core-fixture";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("indexedDB", new IDBFactory());
});

const mainSnapshot: ChatSessionSnapshot = {
  messages: [saved("assistant", "Stored for main", 1)],
  pagination: { hasMore: true, nextOffset: 1, totalMessages: 3 },
  sessionId: "main-stored",
};
const researchSnapshot: ChatSessionSnapshot = {
  messages: [saved("assistant", "Stored for research", 1)],
  pagination: { hasMore: false, completeSnapshot: true },
  sessionId: "research-stored",
};
const roster: AgentsListResult = {
  defaultId: "main",
  mainKey: "main",
  scope: "global",
  agents: [
    { id: "main", kind: "agent" },
    { id: "research", kind: "agent" },
  ],
};

/** A pane on the session that all agents share, whose stored transcript is still being read. */
async function openWhileReading(phase: "connected" | "reconnecting") {
  const hello = gatewayHello([...SESSION_METHODS, "chat.history", "chat.startup"]);
  const answer = Promise.withResolvers<unknown>();
  const app = createChatPaneApplication({
    handlers: { "chat.history": () => answer.promise, "chat.startup": () => answer.promise },
    snapshot: {
      phase,
      hello: {
        ...hello,
        snapshot: {
          sessionDefaults: { defaultAgentId: "main", mainKey: "main", mainSessionKey: "global" },
        },
      } as typeof hello,
    },
  });
  Object.assign(app.context.agents.state.agentsList ?? {}, roster);
  const { client } = app.gateway.snapshot;
  const keyOf = (sessionKey: string) =>
    resolveChatSnapshotKey(
      {
        settings: app.gateway.connection,
        client,
        agentsList: roster,
        hello,
        assistantAgentId: null,
      },
      { sessionKey },
    );
  const store = new SessionSnapshotStore();
  store.write(keyOf("agent:main:main"), mainSnapshot, 100);
  store.write(keyOf("agent:research:main"), researchSnapshot, 100);
  await store.flush();

  const reading = new SessionSnapshotStore();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const read = reading.read.bind(reading);
  vi.spyOn(reading, "read").mockImplementation(async (key) => {
    const snapshot = await read(key);
    started.resolve();
    await release.promise;
    return snapshot;
  });
  onTestFinished(async () => {
    release.resolve();
    await reading.whenIdle();
  });
  const opened = app.openChatPane({ sessionKey: "global", sessionSnapshotStore: reading });
  await started.promise;
  const hydration = chatHistoryRequests(opened.host).initialSnapshotHydration;
  if (!hydration) {
    throw new Error("The stored transcript is not being read.");
  }
  return {
    ...opened,
    app,
    answer,
    finish: async () => {
      release.resolve();
      await hydration.promise;
      await settle();
    },
    cached: () =>
      readChatSessionSnapshot(opened.host.chatMessagesBySession, opened.host, {
        sessionKey: "global",
      }),
    readStored: (sessionKey: string) => new SessionSnapshotStore().read(keyOf(sessionKey)),
  };
}

// From ui/src/pages/chat/chat-page-snapshot-custody.test.ts, which mounts the Solid page.
describe("the stored transcript of the session that all agents share", () => {
  it("is shown for the agent it belongs to", async () => {
    const { host, finish, cached } = await openWhileReading("reconnecting");
    expect(host).toMatchObject({ sessionKey: "global", assistantAgentId: "main" });
    expect(host.chatMessages).toEqual([]);
    await finish();
    expect(host.chatMessages).toEqual(mainSnapshot.messages);
    expect(host.currentSessionId).toBe("main-stored");
    expect(host.chatHistoryPagination).toEqual(mainSnapshot.pagination);
    expect(cached()).toEqual(mainSnapshot);
  });

  it("is not shown once another agent was chosen", async () => {
    const { app, host, finish, cached, readStored } = await openWhileReading("reconnecting");
    const before = {
      currentSessionId: host.currentSessionId,
      chatHistoryPagination: host.chatHistoryPagination,
    };
    app.selection.publish({ selectedId: "research" });
    expect(host.assistantAgentId).toBe("research");
    await finish();
    expect(host.chatMessages).toEqual([]);
    expect(host).toMatchObject(before);
    expect(cached()).toBeNull();
    expect(await readStored("agent:research:main")).toEqual(researchSnapshot);
  });

  it("changes nothing on screen once the gateway has answered", async () => {
    const { host, answer, finish } = await openWhileReading("connected");
    answer.resolve({
      messages: [saved("assistant", "From the gateway", 2)],
      sessionId: "main-current",
    });
    await vi.waitFor(() => expect(host.chatMessages).toHaveLength(1));
    // The memory cache does not have the next message yet.
    const shown = [...host.chatMessages, saved("user", "Just sent", 3)];
    host.chatMessages = shown;
    await finish();
    expect(host.chatMessages).toEqual(shown);
    expect(host.currentSessionId).toBe("main-current");
  });
});
