import { TestBed } from "@angular/core/testing";
import { extractText } from "@ui/lib/chat/message-extract.ts";
import { chatItemGroups } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import { handleChatGatewayEvent } from "@ui/pages/chat/chat-gateway.ts";
import type { ChatHistoryResult } from "@ui/pages/chat/chat-history-snapshot.ts";
import { loadChatHistory } from "@ui/pages/chat/chat-history.ts";
import { chatOutboxOwner } from "@ui/pages/chat/chat-outbox-owner.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { buildChatItems } from "@ui/pages/chat/chat-thread-build.ts";
import { readPendingSendStatus } from "@ui/pages/chat/chat-thread-items.ts";
import { applySessionMessagePayload } from "@ui/pages/chat/session-message-apply.ts";
import {
  applyChatCacheSnapshot,
  readChatSessionSnapshot,
} from "@ui/pages/chat/session-message-cache.ts";
import { captureChatOutboxAdmission } from "@ui/lib/chat/outbox-store.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { createEngineFixture, type EngineFixture } from "./testing/engine-fixture";
import { useChatSendBrowserFixture } from "./testing/outbox-browser";

useChatSendBrowserFixture();

const sessionKey = "agent:main:queue-steer";
const sessionId = "queue-steer-session";
const activeRunId = "active-run";
const queued = {
  id: "queued-steer",
  text: "Take over the other work too",
  createdAt: 2_000,
  sendRunId: "steer-send",
  sendState: "waiting-idle" as const,
  sessionKey,
  agentId: "main",
};
const EARLIER = "Already visible output.";
const LATER = "Later output.";

const native = (role: string, content: string, timestamp: number, metadata: object) => ({
  role,
  content,
  timestamp,
  __openclaw: metadata,
});
const original = native("user", "Original prompt", 1, {
  id: "original",
  seq: 1,
  idempotencyKey: `${activeRunId}:user`,
});
const earlierReply = native("assistant", EARLIER, 5_000, {
  id: "pre-steer",
  seq: 2,
  runId: activeRunId,
});

/** What the pane shows: transcript texts in order, queue rows and the status of the steer. */
function shown({ host, outbox }: EngineFixture) {
  const { inputs, rows } = outbox.display();
  let status: ReturnType<typeof readPendingSendStatus> = null;
  const read = (message: unknown) => {
    const next = readPendingSendStatus(message);
    status = next?.id === queued.id ? next : status;
    return extractText(message);
  };
  const thread = buildChatItems({
    paneId: "steer-lifecycle",
    sessionKey,
    runId: host.chatRunId,
    messages: host.chatMessages,
    queue: host.chatQueue,
    pendingInputs: [...inputs],
    toolMessages: host.chatToolMessages,
    streamSegments: host.chatStreamSegments,
    stream: host.chatStream,
    streamStartedAt: host.chatStreamStartedAt,
    showToolCalls: true,
  }).flatMap((item) =>
    item.kind === "stream"
      ? [item.text]
      : chatItemGroups(item).flatMap((group) => group.messages.map(({ message }) => read(message))),
  );
  return { placed: { thread, queue: rows.map(({ text }) => text) }, status };
}

/** Settles the next time the host stops sending. */
function transportIdle(host: ChatPageHost) {
  return vi.waitFor(() => expect(host.chatSending).toBe(false));
}

function openPane(options: Parameters<typeof createEngineFixture>[0]) {
  const pane = createEngineFixture(options);
  vi.spyOn(pane.host.sessions, "reconcileMutation").mockResolvedValue({ status: "refreshed" });
  vi.spyOn(pane.host.sessions, "listBranches").mockResolvedValue([]);
  onTestFinished(() => pane.host.sessions.dispose());
  return pane;
}

it.each(["custody", "receipt", "retry", "remount", "deferred", "deferred-remount"] as const)(
  "keeps one copy of a steered message in place through %s and history",
  async (mode) => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    onTestFinished(() => void vi.useRealTimers());
    const waitsInQueue = mode.startsWith("deferred");
    const remounts = mode.endsWith("remount");
    const history: ChatHistoryResult = {
      messages: [original],
      sessionId,
      sessionInfo: {
        key: sessionKey,
        sessionId,
        kind: "direct",
        updatedAt: null,
        hasActiveRun: true,
        activeRunIds: [activeRunId],
        status: "running",
      },
      inFlightRun: { runId: activeRunId, text: EARLIER, startedAt: 5_000 },
    };
    const acks = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    let requests = 0;
    const respond = (method: string) =>
      method === "chat.history" ? history : method === "chat.send" ? acks[requests++]!.promise : {};
    const first = openPane({
      respond,
      fields: { sessionKey, currentSessionId: null, chatMessagesBySession: new Map() },
    });
    let pane = first;
    const { host } = first;
    await loadChatHistory(host);
    expect(
      chatOutboxOwner(host).admit(
        host,
        captureChatOutboxAdmission(host, sessionKey, "main"),
        queued,
      ),
    ).toBe("admitted");

    let inQueue = true;
    let replySaved = false;
    let steerSaved = false;
    let continued = false;
    const expectShown = (step: string) => {
      const running = [
        ...(continued ? [replySaved ? LATER : `${EARLIER} ${LATER}`] : replySaved ? [] : [EARLIER]),
      ];
      expect.soft(shown(pane).placed, step).toEqual({
        thread: [
          original.content,
          ...(replySaved ? [EARLIER] : []),
          ...(steerSaved ? [queued.text] : []),
          ...running,
          ...(!steerSaved && !inQueue && !consumedInQueue ? [queued.text] : []),
        ],
        queue: inQueue ? [queued.text] : [],
      });
    };
    // Input that waited in the queue stays out of the thread until its transcript copy arrives.
    let consumedInQueue = false;
    const continueOutput = () => {
      continued = true;
      history.inFlightRun!.text = replySaved ? LATER : `${EARLIER} ${LATER}`;
      handleChatGatewayEvent(pane.host, {
        sessionKey,
        runId: activeRunId,
        state: "delta",
        message: { role: "assistant", content: history.inFlightRun!.text },
      });
    };

    expectShown("queued");
    expect(pane.outbox.can().steer).toBe(true);
    pane.actions.queue.steer(queued.id);
    await vi.waitFor(() => expect(requests).toBe(1));
    inQueue = false;
    expectShown("request sent");

    if (mode === "retry") {
      acks[0]!.reject(new Error("Steer rejected"));
      await transportIdle(host);
      expectShown("rejected");
      expect.soft(host.chatQueue).toMatchObject([{ id: queued.id, sendState: "failed" }]);
      expect.soft(shown(pane).status).toMatchObject({ id: queued.id, state: "failed" });
      continueOutput();
      expectShown("output after the rejection");
      pane.actions.queue.retry(queued.id);
      await vi.waitFor(() => expect(requests).toBe(2));
      expectShown("retry sent");
    }
    acks[mode === "retry" ? 1 : 0]!.resolve({
      runId: queued.sendRunId,
      status: "started",
      ...(mode === "receipt" || mode === "remount" ? { messageSeq: 3 } : {}),
    });
    await transportIdle(host);
    expect(host.chatRunId).toBe(activeRunId);
    expectShown("acknowledged");

    if (mode === "custody" || mode === "retry" || waitsInQueue) {
      inQueue = waitsInQueue;
      history.pendingInputs = {
        items: [
          {
            id: "accepted-steer",
            runId: queued.sendRunId,
            message: { role: "user", content: queued.text, timestamp: 10_000 },
            acceptedAt: 10_000,
            state: "queued",
            ...(waitsInQueue ? { queued: true } : {}),
          },
        ],
        total: 1,
        queuedCount: waitsInQueue ? 1 : 0,
      };
    }
    await loadChatHistory(host);
    expectShown("history without the transcript copy");

    if (remounts) {
      history.messages = [original, earlierReply];
      history.inFlightRun!.text = "";
      replySaved = true;
      applySessionMessagePayload(host, { message: earlierReply, runId: activeRunId }, true, {
        kind: "live",
        activeRunId,
      });
      expectShown("reply saved before history");
      await loadChatHistory(host);
      const cached = readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey });
      expect(cached).not.toBeNull();
      first.page.destroy();
      TestBed.resetTestingModule();
      pane = openPane({
        respond,
        connection: first,
        fields: {
          sessionKey,
          chatSubmissions: host.chatSubmissions,
          chatMessagesBySession: host.chatMessagesBySession,
        },
      });
      applyChatCacheSnapshot(pane.host, cached!);
      await loadChatHistory(pane.host);
      expectShown("new pane");
    }

    consumedInQueue = inQueue;
    inQueue = false;
    history.pendingInputs = { items: [], total: 0, queuedCount: 0 };
    history.inputReceipts = [
      { runId: queued.sendRunId, state: "consumed", consumedByEventId: "persisted-steer" },
    ];
    await loadChatHistory(pane.host);
    expectShown("consumed before the transcript page");
    if (!continued) {
      continueOutput();
    }
    expectShown("output continues");

    const steer = {
      ...native("user", queued.text, 10_000, {
        id: "persisted-steer",
        seq: 3,
        idempotencyKey: `${queued.sendRunId}:user`,
        steerTargetRunId: activeRunId,
      }),
    };
    steerSaved = true;
    applySessionMessagePayload(pane.host, { message: steer }, true, {
      kind: "live",
      activeRunId,
    });
    history.messages = [...history.messages!, steer];
    await loadChatHistory(pane.host);
    expectShown("transcript copy replaces the local one");

    history.messages = [
      original,
      earlierReply,
      steer,
      native("assistant", LATER, 11_000, { id: "post-steer", seq: 4, runId: activeRunId }),
    ];
    history.inFlightRun = undefined;
    history.sessionInfo = {
      ...history.sessionInfo!,
      hasActiveRun: false,
      activeRunIds: [],
      status: "done",
      lastRunId: activeRunId,
    };
    await loadChatHistory(pane.host);
    expect.soft(shown(pane).placed, "finished").toEqual({
      thread: [original.content, EARLIER, queued.text, LATER],
      queue: [],
    });
  },
);
