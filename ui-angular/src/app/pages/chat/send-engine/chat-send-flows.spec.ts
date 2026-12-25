import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import { openControlUiDatabase, requestResult } from "@ui/lib/chat/control-ui-database.runtime.ts";
import { listStoredChatOutboxes } from "@ui/lib/chat/outbox-store-projection.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { idleHistory, sessionRows } from "./testing/chat-send-host";
import { provideRenderedDialogs } from "./testing/confirm-dialog-dom";
import { createEngineFixture, type EngineFixture } from "./testing/engine-fixture";
import { useChatSendBrowserFixture } from "./testing/outbox-browser";

useChatSendBrowserFixture();

type Responses = Record<string, (params: Record<string, unknown>) => unknown>;

const key = "agent:main:main";
const started = ({ idempotencyKey }: Record<string, unknown>) => ({
  runId: idempotencyKey,
  status: "started",
});

function open(responses: Responses = {}, fields: Partial<EngineFixture["host"]> = {}) {
  const all: Responses = {
    "chat.send": started,
    "chat.history": () => idleHistory(),
    "models.list": () => ({ models: [] }),
    "sessions.list": () => sessionRows(),
    ...responses,
  };
  const pane = createEngineFixture({
    respond: (method, params) => all[method]?.(params) ?? {},
    fields,
  });
  onTestFinished(() => pane.host.sessions.dispose());
  return pane;
}

/** Leaves the page as a reload does: the outbox storage is all that remains. */
function closePane(pane: EngineFixture) {
  pane.page.destroy();
  TestBed.resetTestingModule();
}

const calls = ({ request }: EngineFixture, method: string) =>
  request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);

async function submit(pane: EngineFixture, message: string) {
  pane.host.chatMessage = message;
  await pane.actions.submit();
}

describe("slash commands", () => {
  const running = { chatRunId: "active-run" };

  it("stops the run with /stop instead of sending a message", async () => {
    const pane = open({ "sessions.abort": () => ({ status: "aborted" }) }, running);
    await submit(pane, "/stop");
    await vi.waitFor(() =>
      expect(calls(pane, "sessions.abort")).toEqual([{ key, userInitiated: true }]),
    );
    expect(pane.sent()).toEqual([]);
    expect(pane.outbox.queue()).toEqual([]);
    expect(pane.host.chatMessage).toBe("");
  });

  it("delivers /steer to the running turn", async () => {
    const pane = open(
      { "chat.send": () => ({ status: "started", runId: "steer-run", messageSeq: 2 }) },
      {
        ...running,
        sessionsResult: sessionRows({
          key,
          kind: "direct",
          updatedAt: 1,
          hasActiveRun: true,
          activeRunIds: ["active-run"],
          status: "running",
        }),
      },
    );
    await submit(pane, "/steer look at the tests first");
    await vi.waitFor(() => expect(pane.sent()).toHaveLength(1));
    expect(calls(pane, "chat.send")).toEqual([
      expect.objectContaining({ sessionKey: key, message: "look at the tests first" }),
    ]);
    expect(pane.host.chatRunId).toBe("active-run");
  });

  it("sends a command that the browser does not know as a message", async () => {
    const pane = open();
    await submit(pane, "/not-a-command with text");
    await vi.waitFor(() =>
      expect(calls(pane, "chat.send")).toEqual([
        expect.objectContaining({ message: "/not-a-command with text" }),
      ]),
    );
  });

  it("runs a command written offline before the message after it", async () => {
    const patched = Promise.withResolvers<unknown>();
    const responses = {
      "sessions.describe": () => ({ session: { key, kind: "direct", updatedAt: 1 } }),
      "sessions.patch": () => patched.promise,
    };
    const pane = open(responses, { connected: false });
    await submit(pane, "/think high");
    await submit(pane, "After the command");
    expect(pane.outbox.queue()).toMatchObject([
      { text: "/think high", localCommandName: "think" },
      { text: "After the command" },
    ]);
    closePane(pane);

    const next = open(responses);
    const resuming = resumeStoredChatOutboxes(next.host);
    await vi.waitFor(() =>
      expect(calls(next, "sessions.patch")).toEqual([
        expect.objectContaining({ key, thinkingLevel: "high" }),
      ]),
    );
    expect(next.sent()).toEqual([]);
    patched.resolve({ ok: true, key, path: "", entry: { thinkingLevel: "high" } });
    await resuming;
    await vi.waitFor(() =>
      expect(calls(next, "chat.send")).toEqual([
        expect.objectContaining({ message: "After the command" }),
      ]),
    );
    expect(calls(next, "sessions.patch")).toHaveLength(1);
  });
});

describe("attachments", () => {
  const base64 = btoa("attached text");
  const file = (id = "file"): ChatAttachment => ({
    id,
    mimeType: "text/plain",
    fileName: "notes.txt",
    dataUrl: `data:text/plain;base64,${base64}`,
  });
  const sentFiles = (pane: EngineFixture) =>
    pane.sent().map(([, params]) => (params as { attachments?: unknown }).attachments);
  const delivered = [
    [expect.objectContaining({ mimeType: "text/plain", fileName: "notes.txt", content: base64 })],
  ];

  async function storedPayloads() {
    const database = await openControlUiDatabase();
    const store = database.transaction("outboxPayloads").objectStore("outboxPayloads");
    return requestResult(store.count());
  }

  it("sends a file without text and clears the composer", async () => {
    const pane = open({}, { chatAttachments: [file()] });
    await pane.actions.submit();
    await vi.waitFor(() => expect(sentFiles(pane)).toEqual(delivered));
    expect(pane.host.chatAttachments).toEqual([]);
  });

  it("keeps an offline file through a reload, sends it once and then deletes it", async () => {
    const first = open({}, { connected: false, chatAttachments: [file()] });
    await submit(first, "See the file");
    await vi.waitFor(async () => expect(await storedPayloads()).toBe(1));
    expect(JSON.stringify(listStoredChatOutboxes(first.host))).not.toContain(base64);
    closePane(first);

    const second = open();
    expect(second.outbox.queue()).toMatchObject([
      { text: "See the file", attachments: [{ fileName: "notes.txt" }] },
    ]);
    await resumeStoredChatOutboxes(second.host);
    await resumeStoredChatOutboxes(second.host);
    expect(sentFiles(second)).toEqual(delivered);
    await vi.waitFor(async () => expect(await storedPayloads()).toBe(0));
    expect(listStoredChatOutboxes(second.host)).toEqual([]);
  });

  it("deletes the stored file with its row", async () => {
    const pane = open({}, { connected: false, chatAttachments: [file()] });
    await submit(pane, "Not needed");
    await vi.waitFor(async () => expect(await storedPayloads()).toBe(1));
    pane.actions.queue.remove(pane.outbox.queue()[0]!.id);
    expect(pane.outbox.queue()).toEqual([]);
    await vi.waitFor(async () => expect(await storedPayloads()).toBe(0));
  });

  it("fails visibly when the stored file is gone and does not send the text alone", async () => {
    const first = open({}, { connected: false, chatAttachments: [file()] });
    await submit(first, "See the file");
    await vi.waitFor(async () => expect(await storedPayloads()).toBe(1));
    closePane(first);
    const database = await openControlUiDatabase();
    await requestResult(
      database.transaction("outboxPayloads", "readwrite").objectStore("outboxPayloads").clear(),
    );

    const second = open();
    await resumeStoredChatOutboxes(second.host);
    await vi.waitFor(() =>
      expect(second.outbox.queue()).toMatchObject([
        { text: "See the file", sendState: "failed", attachmentStorageError: "missing" },
      ]),
    );
    expect(second.outbox.queue()[0]!.sendError).toBeTruthy();
    expect(second.sent()).toEqual([]);
  });
});

describe("a runtime that refuses the session's restrictions", () => {
  const recovery = {
    action: "use-native-permissions",
    sessionId: "original-session",
    lifecycleRevision: "original-revision",
    expectedPermissionMode: "guarded",
    expectedSandboxMode: null,
    expectedNativeRuntimeConsent: null,
  };

  function refuseFirst() {
    provideRenderedDialogs();
    let sends = 0;
    const row = {
      key,
      kind: "direct" as const,
      updatedAt: 1,
      sessionId: recovery.sessionId,
      permissionMode: "guarded" as const,
      model: "original",
      modelProvider: "fixture",
      agentRuntime: { id: "opencode", source: "session-key" as const },
    };
    const pane = open(
      {
        "sessions.list": () => sessionRows(row),
        "config.get": () => ({ hash: "revision", config: { agents: { entries: {} } } }),
        "sessions.patch": () => ({
          ok: true,
          key,
          path: "",
          entry: { sessionId: recovery.sessionId, permissionMode: "full", updatedAt: 2 },
        }),
        "chat.send": (params) => {
          if (++sends > 1) {
            return started(params);
          }
          throw new GatewayRequestError({
            code: "INVALID_REQUEST",
            message: "Admission refused",
            details: {
              code: "AGENT_RUNTIME_RESTRICTED",
              runtimeId: "opencode",
              runtimeLabel: "OpenCode",
              reason: "sandbox",
              recovery,
            },
          });
        },
      },
      { sessionsResult: sessionRows(row), currentSessionId: recovery.sessionId },
    );
    return pane;
  }
  const press = async (label: string) => {
    const button = await vi.waitFor(() => {
      const found = [...document.querySelectorAll("openclaw-modal-actions button")].find(
        ({ textContent }) => textContent === label,
      );
      if (!(found instanceof HTMLButtonElement)) {
        throw new Error(`No "${label}" button`);
      }
      return found;
    });
    button.click();
  };

  it("asks once, relaxes only this session and sends the same message again", async () => {
    const pane = refuseFirst();
    const sending = submit(pane, "Run it natively");
    await press("Continue for this session");
    await sending;
    await vi.waitFor(() => expect(pane.sent()).toHaveLength(2));
    const [refused, accepted] = calls(pane, "chat.send") as Record<string, unknown>[];
    expect(accepted).toMatchObject({ message: "Run it natively", sessionKey: key });
    expect(accepted!["message"]).toBe(refused!["message"]);
    expect(calls(pane, "sessions.patch")).toEqual([
      expect.objectContaining({
        key,
        expectedSessionId: recovery.sessionId,
        nativeRuntimeConsent: "opencode",
        permissionMode: "full",
        sandboxMode: "off",
      }),
    ]);
    expect(document.querySelector("openclaw-modal-dialog")).toBeNull();
  });

  it("changes and sends nothing after a cancel", async () => {
    const pane = refuseFirst();
    const sending = submit(pane, "Run it natively");
    await press("Cancel");
    await sending;
    expect(calls(pane, "sessions.patch")).toEqual([]);
    expect(pane.sent()).toHaveLength(1);
    expect(
      [pane.host.chatMessage, ...pane.outbox.queue().map(({ text }) => text)].filter(Boolean),
    ).toEqual(["Run it natively"]);
  });
});

it("leaves the draft alone while the composer may not send", async () => {
  const pane = createEngineFixture({ canSend: false });
  onTestFinished(() => pane.host.sessions.dispose());
  await submit(pane, "Read only");
  await vi.dynamicImportSettled();
  expect(pane.request).not.toHaveBeenCalled();
  expect(pane.outbox.queue()).toEqual([]);
  expect(pane.host.chatMessage).toBe("Read only");
});
