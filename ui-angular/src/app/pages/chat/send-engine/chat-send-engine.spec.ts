import { TestBed } from "@angular/core/testing";
import { listStoredChatOutboxes } from "@ui/lib/chat/outbox-store-projection.ts";
import { applyChatPendingInputs } from "@ui/pages/chat/chat-pending-inputs.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  QUEUED_MESSAGE_EDIT_CONFLICT_ERROR,
  QUEUED_MESSAGE_REMOVAL_CONFLICT_ERROR,
} from "@ui/pages/chat/queued-message-edit.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { idleHistory, memoryStorage, SEND_METHODS, sessionRows } from "./testing/chat-send-host";
import { createEngineFixture, type EngineFixture } from "./testing/engine-fixture";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  return () => vi.unstubAllGlobals();
});

const texts = (queue: readonly { text: string }[]) => queue.map(({ text }) => text);

async function queueOffline(fixture: EngineFixture, ...messages: string[]) {
  fixture.host.connected = false;
  for (const message of messages) {
    fixture.host.chatMessage = message;
    await fixture.actions.submit();
  }
  return fixture.outbox.queue().map(({ id }) => id);
}

function reconnect(host: ChatPageHost) {
  host.connected = true;
  host.connectionEpoch = (host.connectionEpoch ?? 0) + 1;
}

const started = (method: string, params: Record<string, unknown>) =>
  method === "chat.send"
    ? { runId: params["idempotencyKey"], status: "started" }
    : method === "chat.history"
      ? idleHistory()
      : {};

describe("sending", () => {
  it("sends a connected draft once and clears the composer", async () => {
    const fixture = createEngineFixture({ respond: started });
    fixture.host.chatMessage = "Hello there";
    await fixture.actions.submit();
    await vi.waitFor(() => expect(fixture.sent()).toHaveLength(1));
    expect(fixture.sent()[0]![1]).toMatchObject({
      sessionKey: "agent:main:main",
      message: "Hello there",
      idempotencyKey: expect.any(String),
    });
    expect(fixture.host.chatMessage).toBe("");
  });

  it("queues offline, survives a new pane and sends once with one identity", async () => {
    const first = createEngineFixture({ respond: started });
    await queueOffline(first, "Written offline");
    expect(texts(first.outbox.queue())).toEqual(["Written offline"]);
    expect(first.sent()).toHaveLength(0);
    expect(first.host.chatMessage).toBe("");
    first.page.destroy();
    TestBed.resetTestingModule();

    const second = createEngineFixture({ respond: started });
    expect(texts(second.outbox.queue())).toEqual(["Written offline"]);
    await resumeStoredChatOutboxes(second.host);
    await resumeStoredChatOutboxes(second.host);
    expect(second.sent()).toHaveLength(1);
    expect(second.sent()[0]![1]).toMatchObject({ message: "Written offline" });
    await vi.waitFor(() => expect(listStoredChatOutboxes(second.host)[0]?.queue ?? []).toEqual([]));
  });

  it("stops updating and leaves the outbox when the page is destroyed", async () => {
    const fixture = createEngineFixture();
    await queueOffline(fixture, "One");
    fixture.page.destroy();
    const before = fixture.outbox.queue();
    TestBed.resetTestingModule();
    const other = createEngineFixture();
    await queueOffline(other, "Two");
    expect(texts(other.outbox.queue())).toEqual(["One", "Two"]);
    expect(fixture.outbox.queue()).toBe(before);
  });
});

describe("queue", () => {
  it("reorders and removes rows", async () => {
    const fixture = createEngineFixture();
    const [first, second] = await queueOffline(fixture, "One", "Two");
    fixture.actions.queue.move(second!, first!);
    expect(texts(fixture.outbox.queue())).toEqual(["Two", "One"]);
    fixture.actions.queue.remove(first!);
    expect(texts(fixture.outbox.queue())).toEqual(["Two"]);
    expect(fixture.onDiscarded).toHaveBeenCalledOnce();
    expect(texts(listStoredChatOutboxes(fixture.host)[0]!.queue)).toEqual(["Two"]);
  });

  it("parks rows on pause, keeps them through a reconnect and clears or resumes them", async () => {
    const fixture = createEngineFixture({ respond: started });
    const [first] = await queueOffline(fixture, "One");
    expect(fixture.outbox.parked().size).toBe(0);
    fixture.actions.queue.pause();
    expect([...fixture.outbox.parked()]).toEqual([first]);
    reconnect(fixture.host);
    await resumeStoredChatOutboxes(fixture.host);
    expect(fixture.sent()).toHaveLength(0);
    fixture.actions.queue.resume();
    expect(fixture.outbox.parked().size).toBe(0);
    await vi.waitFor(() => expect(fixture.sent()).toHaveLength(1));

    await queueOffline(fixture, "Two");
    fixture.actions.queue.pause();
    fixture.actions.queue.clear();
    expect(texts(fixture.outbox.queue())).not.toContain("Two");
  });

  it("edits one row at a time and protects it while it is open", async () => {
    const fixture = createEngineFixture();
    const { actions, outbox, host } = fixture;
    const [first, second] = await queueOffline(fixture, "One", "Two");
    expect(outbox.queuedEdit()).toBeNull();
    actions.queue.edit(first!);
    expect(outbox.queuedEdit()).toMatchObject({ id: first, draftText: "One" });
    actions.queue.update("One, changed");
    expect(outbox.queuedEdit()?.draftText).toBe("One, changed");
    actions.queue.remove(first!);
    expect(host.lastError).toBe(QUEUED_MESSAGE_REMOVAL_CONFLICT_ERROR);
    actions.queue.edit(second!);
    expect(host.lastError).toBe(QUEUED_MESSAGE_EDIT_CONFLICT_ERROR);
    actions.queue.cancelEdit();
    expect(outbox.queuedEdit()).toBeNull();
    expect(texts(outbox.queue())).toEqual(["One", "Two"]);
  });

  it("saves an edit in place", async () => {
    const fixture = createEngineFixture();
    const [first] = await queueOffline(fixture, "One", "Two");
    fixture.actions.queue.edit(first!);
    fixture.actions.queue.update("One, changed");
    fixture.actions.queue.submit();
    await vi.waitFor(() => expect(texts(fixture.outbox.queue())).toEqual(["One, changed", "Two"]));
    expect(fixture.outbox.queuedEdit()).toBeNull();
  });
});

describe("permissions", () => {
  const session = { key: "agent:main:main", kind: "direct" as const, updatedAt: 1 };

  it("follows sharing, provider review, scopes and the running turn", () => {
    const { outbox, blocked, host, gateway } = createEngineFixture({
      fields: { sessionsResult: sessionRows(session) },
    });
    expect(outbox.can()).toEqual({
      retry: true,
      resume: true,
      steer: false,
      move: true,
      edit: true,
      dismissPendingInput: true,
      steerNow: true,
    });
    host.chatRunId = "run-1";
    expect(outbox.can().steer).toBe(true);
    blocked.set(true);
    expect(outbox.can()).toMatchObject({
      steer: false,
      move: false,
      edit: false,
      dismissPendingInput: false,
      steerNow: false,
    });
    blocked.set(false);
    host.sessionsResult = sessionRows({ ...session, sharingRole: "viewer" });
    expect(outbox.can()).toMatchObject({ dismissPendingInput: false, steerNow: false });
    host.sessionsResult = sessionRows({
      ...session,
      sharingRole: "member",
      invitedAccess: "send",
    });
    expect(outbox.can()).toMatchObject({ steerNow: false, steer: false });
    host.sessionsResult = sessionRows(session);
    gateway.publish({ hello: gatewayHello(SEND_METHODS, ["operator.read"]) });
    expect(outbox.can()).toMatchObject({ dismissPendingInput: false, steerNow: false });
    gateway.publish({ hello: gatewayHello([]) });
    expect(outbox.can()).toMatchObject({ dismissPendingInput: false, steerNow: false });
  });

  it("refuses pending-input actions of catalog sessions", () => {
    const { outbox } = createEngineFixture({ native: false });
    expect(outbox.can()).toMatchObject({ dismissPendingInput: false, steerNow: false });
  });

  it("checks again when a retained action runs", async () => {
    const fixture = createEngineFixture();
    const [first, second] = await queueOffline(fixture, "One", "Two");
    const { move, edit } = fixture.actions.queue;
    fixture.blocked.set(true);
    move(second!, first!);
    edit(first!);
    expect(texts(fixture.outbox.queue())).toEqual(["One", "Two"]);
    expect(fixture.outbox.queuedEdit()).toBeNull();
  });
});

describe("pending inputs", () => {
  const sessionId = "physical-session";
  const input = (id: string) => ({
    id,
    runId: `${id}-run`,
    acceptedAt: 1,
    state: "cancelled" as const,
    message: { role: "user", content: id, timestamp: 1 },
  });

  function withInputs(scopes?: string[]) {
    const fixture = createEngineFixture({
      respond: (method) =>
        method === "chat.pendingInputs.dismiss"
          ? { dismissedIds: ["one"], runIds: ["one-run"], missingIds: [] }
          : {},
      hello: gatewayHello(SEND_METHODS, scopes),
      fields: { currentSessionId: sessionId },
    });
    applyChatPendingInputs(fixture.host, { total: 2, items: [input("one"), input("two")] });
    return fixture;
  }
  const dismissals = (fixture: EngineFixture) =>
    fixture.request.mock.calls.filter(([method]) => method === "chat.pendingInputs.dismiss");

  it("dismisses through the current connection", async () => {
    const fixture = withInputs();
    expect(fixture.outbox.pendingInputs()?.page?.items).toHaveLength(2);
    fixture.actions.dismissPendingInput("one");
    await vi.waitFor(() => expect(dismissals(fixture)).toHaveLength(1));
    expect(dismissals(fixture)[0]![1]).toMatchObject({ sessionId });
  });

  it("does not ask the Gateway without permission", async () => {
    const fixture = withInputs(["operator.read"]);
    fixture.actions.dismissPendingInput("one");
    await vi.dynamicImportSettled();
    expect(dismissals(fixture)).toHaveLength(0);
  });
});
