import { computed } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { BROWSER_ANNOTATION_EVENT } from "@ui/components/browser/browser-annotation-event.ts";
import {
  COMMAND_PALETTE_TARGET_EVENT,
  type CommandPaletteTargetDetail,
} from "@ui/components/command-palette-contract.ts";
import { CHAT_ROUTE_READY_EVENT } from "@ui/pages/chat/chat-history-events.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createChatPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  settle,
  type OpenedChatPane,
} from "./testing/pane-core-fixture";

type Init = NonNullable<Parameters<typeof createChatPaneApplication>[0]>;
type Inputs = Parameters<ReturnType<typeof createChatPaneApplication>["openChatPane"]>[0];

function openPane(init: Init = {}, inputs: Inputs = {}) {
  const application = createChatPaneApplication({ agentModel: "openai/gpt-5", ...init });
  return { ...application, ...application.openChatPane(inputs) };
}

function mountComposer(page: Pick<OpenedChatPane, "pane" | "element">) {
  const textarea = document.createElement("textarea");
  page.element.append(textarea);
  onTestFinished(page.pane.state.composer.element.attach(textarea));
  return textarea;
}

const press = (target: EventTarget, key: string) => {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  target.dispatchEvent(event);
  return event;
};

describe("trying a failed run again when the limit resets", () => {
  const failed = (more: Partial<GatewaySessionRow> = {}) =>
    sessionRow({ status: "failed", lastRunId: "run-1", updatedAt: Date.now(), ...more });

  async function openFailed() {
    const page = openPane({ rows: [failed()] });
    await settle();
    const timer = () => page.pane.chatProps().retryTimer!;
    const retry = vi.fn();
    const arm = (delay = 60_000, automatic = false) => {
      timer().prepare("run-1", Date.now() + delay, retry, automatic)?.();
      return timer().runId;
    };
    return { ...page, timer, retry, arm };
  }

  it("runs once at that time", async () => {
    const page = await openFailed();
    expect(page.arm(40)).toBe("run-1");
    expect(page.retry).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(page.retry).toHaveBeenCalledOnce());
    expect(page.timer().runId).toBeUndefined();
  });

  it("tells the row that offers it when it is no longer possible", async () => {
    const page = await openFailed();
    const resetAt = Date.now() + 60_000;
    const offered = computed(() =>
      Boolean(page.timer().prepare("run-1", resetAt, page.retry)),
    );
    expect(offered()).toBe(true);
    page.element.presented = false;
    await settle();
    expect(offered()).toBe(false);
    page.element.presented = true;
    await settle();
    expect(offered()).toBe(true);
  });

  it("can be cancelled", async () => {
    const page = await openFailed();
    page.arm();
    page.timer().cancel();
    expect(page.timer().runId).toBeUndefined();
  });

  it.each([
    ["a draft", (page) => page.host.handleChatDraftChange("Edited", [])],
    ["a hidden pane", (page) => (page.element.presented = false)],
    ["a lost connection", (page) => page.disconnect()],
    [
      "another model",
      async (page) => {
        page.setRows([failed({ model: "other", modelProvider: "openai" })]);
        await page.sessions.refresh({ force: true });
      },
    ],
    [
      "a run that ended well",
      async (page) => {
        page.setRows([failed({ status: "done" })]);
        await page.sessions.refresh({ force: true });
      },
    ],
  ] satisfies [string, (page: Awaited<ReturnType<typeof openFailed>>) => unknown][])(
    "is dropped by %s",
    async (_name, change) => {
      const page = await openFailed();
      expect(page.arm()).toBe("run-1");
      await change(page);
      await settle();
      expect(page.host.autoRetryRunId).toBeUndefined();
      page.element.presented = true;
      expect(page.pane.chatProps().retryTimer?.runId).toBeUndefined();
    },
  );

  it("starts by itself only for the run that was let to", async () => {
    const page = await openFailed();
    expect(page.arm(60_000, true)).toBeUndefined();
    page.host.autoRetryRunId = "run-1";
    expect(page.arm(60_000, true)).toBe("run-1");
    expect(page.host.autoRetryRunId).toBeUndefined();
  });

  it("refuses another run, and a time that has passed", async () => {
    const page = await openFailed();
    expect(page.timer().prepare("run-2", Date.now() + 1_000, page.retry)).toBeUndefined();
    expect(page.timer().prepare("run-1", Date.now() - 1, page.retry)).toBeUndefined();
  });
});

describe("messages that others reply to", () => {
  const reply = (id: string, target: string, result?: Record<string, unknown>) => ({
    role: "user",
    content: `Reply ${id}`,
    __openclaw: { id, replyToId: target, ...(result && { replyToMessage: result }) },
  });

  it("are read from the transcript, with the reason when they are missing", async () => {
    const original = { role: "assistant", content: "Original" };
    const page = openPane({
      handlers: {
        "chat.history": () => ({
          sessionId: SESSION_ID,
          sessionInfo: sessionRow({ status: "done" }),
          messages: [
            reply("r1", "m1", { ok: true, message: original }),
            reply("r2", "m2", { ok: false, unavailableReason: "oversized" }),
            reply("r3", "m3", { ok: false, unavailableReason: "not_found" }),
          ],
        }),
      },
    });
    await vi.waitFor(() => expect(page.host.chatMessages).toHaveLength(3));
    await settle();
    const access = page.pane.chatProps().replyMessageAccess!;
    expect(access.read("m1")).toEqual(original);
    expect(access.status("m1")).toBeUndefined();
    expect(access.status("m2")).toBe("oversized");
    expect(access.status("m3")).toBe("missing");
    expect(access.status("m4")).toBe("pending");
  });

  it("go into the address when the pane is the one on screen", async () => {
    const page = openPane({}, { routeFace: "chat" });
    await settle();
    await page.pane.chatProps().replyMessageAccess!.open("m1");
    const [face, address] = vi.mocked(page.context.replace).mock.calls[0]!;
    expect(face).toBe("chat");
    const { searchParams } = address as unknown as URL;
    expect(searchParams.get("message")).toBe("m1");
    expect(searchParams.get("transcript")).toBe(SESSION_ID);
  });

  it("are looked up in place by a pane without an address", async () => {
    const page = openPane({
      handlers: {
        "chat.history": () => ({
          sessionId: SESSION_ID,
          sessionInfo: sessionRow({ status: "done" }),
          messages: [{ role: "assistant", content: "Here", __openclaw: { id: "m1", seq: 1 } }],
        }),
      },
    });
    await vi.waitFor(() => expect(page.host.chatMessages).toHaveLength(1));
    await settle();
    const opened = page.pane.chatProps().replyMessageAccess!.open("m1");
    expect(page.pane.chatProps().replyMessageAccess?.navigationId).toBe("m1");
    await opened;
    expect(page.context.replace).not.toHaveBeenCalled();
    expect(page.pane.chatProps().replyMessageAccess?.navigationId).toBeNull();
  });
});

describe("what the conversation waits for", () => {
  const question = (id: string, sessionKey: string) => ({
    id,
    sessionKey,
    status: "pending",
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 60_000,
    questions: [{ questionId: "q", header: "Color", question: "Which color?", options: [] }],
  });

  it("shows the questions of this session until they are answered", async () => {
    const page = openPane({
      handlers: {
        "question.list": () => ({
          questions: [question("mine", SESSION_KEY), question("other", "agent:main:other")],
        }),
      },
    });
    await settle();
    const ids = () => page.pane.chatProps().gatewayQuestionPrompts?.map(({ id }) => id);
    expect(ids()).toEqual(["mine"]);
    page.emit("question.requested", question("second", SESSION_KEY));
    expect(ids()).toEqual(["mine", "second"]);
    page.disconnect();
    await settle();
    page.reconnect();
    await settle();
    expect(ids()).toContain("mine");
  });

  it("shows an approval of this session and counts the others", async () => {
    const page = openPane();
    await settle();
    const approval = (id: string, sessionKey: string) => ({
      id,
      kind: "exec",
      createdAtMs: 1,
      expiresAtMs: Date.now() + 60_000,
      request: { command: "ls", sessionKey, agentId: "main" },
    });
    const decideApproval = vi.fn();
    Object.assign(page.context.overlays, { decideApproval });
    page.overlays.publish({
      approvalQueue: [approval("a1", SESSION_KEY), approval("a2", "agent:main:other")],
    });
    const props = page.pane.chatProps();
    expect(props.inlineApproval?.id).toBe("a1");
    expect(props.approvalPendingCount).toBe(1);
    props.onApprovalDecision?.("a1", "deny");
    expect(decideApproval).toHaveBeenCalledWith("deny", "a1", props.inlineApproval);
  });
});

describe("keyboard, focus and messages from other parts", () => {
  it("gives a printable key to the composer of the active pane only", async () => {
    const page = openPane();
    const textarea = mountComposer(page);
    await settle();
    press(document.body, "h");
    expect(document.activeElement).toBe(textarea);
    textarea.blur();
    page.element.active = false;
    press(document.body, "h");
    expect(document.activeElement).not.toBe(textarea);
  });

  it("claims the pane when it is touched", async () => {
    const page = openPane();
    await settle();
    page.element.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(page.inputs.onFocusPane()).toHaveBeenCalledWith("single");
  });

  it("stops the run with Escape, unless the composer needs that key", async () => {
    const page = openPane({
      rows: [sessionRow({ status: "running", hasActiveRun: true, activeRunIds: ["run-1"] })],
    });
    await settle();
    page.host.chatRunId = "run-1";
    page.host.chatStream = "";
    let menu = true;
    expect(press(document.body, "Escape").defaultPrevented).toBe(false);
    onTestFinished(page.pane.bindings.registerComposerView({ ownsEscape: () => menu }));
    expect(press(document.body, "Escape").defaultPrevented).toBe(false);
    menu = false;
    expect(press(document.body, "Escape").defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(page.calls("chat.abort")).toHaveLength(1));
  });

  it("offers the active pane to the command palette", async () => {
    const targets: CommandPaletteTargetDetail[] = [];
    const listen = (event: Event) =>
      targets.push((event as CustomEvent<CommandPaletteTargetDetail>).detail);
    document.addEventListener(COMMAND_PALETTE_TARGET_EVENT, listen);
    onTestFinished(() => document.removeEventListener(COMMAND_PALETTE_TARGET_EVENT, listen));
    const page = openPane();
    await settle();
    targets.at(-1)?.onSlashCommand?.("/model");
    expect(page.host.chatMessage).toBe("/model ");
    page.element.presented = false;
    await settle();
    expect(targets.at(-1)?.onSlashCommand).toBeNull();
  });

  it("attaches a page that was marked in the browser panel", async () => {
    const page = openPane();
    await settle();
    const event = new CustomEvent(BROWSER_ANNOTATION_EVENT, {
      cancelable: true,
      detail: {
        dataUrl: "data:image/png;base64,iVBORw0KGgo=",
        fileName: "marked.png",
        modelContext: "The marked button",
        card: { title: "Page", displayUrl: "example.test", markedRegionCount: 1 },
      },
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(page.host.chatAttachments).toMatchObject([
      { browserAnnotation: { modelContext: "The marked button" } },
    ]);
  });
});

describe("what the page relies on", () => {
  it("hears once that the pane has a composer, and can focus it", async () => {
    const page = openPane({}, { focusComposer: true });
    await settle();
    expect(page.events()).not.toContain(CHAT_ROUTE_READY_EVENT);
    expect(page.element.composerReady).toBe(false);
    expect(page.element.focusComposerInput()).toBe(false);
    const textarea = mountComposer(page);
    await settle();
    expect(page.events().filter((type) => type === CHAT_ROUTE_READY_EVENT)).toHaveLength(1);
    expect(document.activeElement).toBe(textarea);
    expect(page.element.composerElement).toBe(textarea);
    page.element.active = false;
    expect(page.element.focusComposerInput()).toBe(false);
  });

  it("waits for the first transcript and the stored draft", async () => {
    const history = Promise.withResolvers<unknown>();
    const page = openPane({ handlers: { "chat.history": () => history.promise } });
    let restored = false;
    const waiting = page.element.composerRestored.then(() => (restored = true));
    await settle();
    expect(restored).toBe(false);
    history.resolve({
      messages: [],
      sessionId: SESSION_ID,
      sessionInfo: sessionRow({ status: "done" }),
    });
    await settle();
    await waiting;
    expect(restored).toBe(true);
  });

  it("starts the welcome of a new installation once, when it is on screen", async () => {
    const key = "agent:main:dashboard:welcome";
    const page = openPane(
      {
        rows: [sessionRow({ key, status: "done" })],
        handlers: { "openclaw.setup.welcome.start": () => ({ started: false }) },
      },
      { sessionKey: key, presented: false },
    );
    await settle();
    expect(page.calls("openclaw.setup.welcome.start")).toEqual([]);
    page.element.presented = true;
    await vi.waitFor(() => expect(page.calls("openclaw.setup.welcome.start")).toHaveLength(1));
    page.element.presented = false;
    page.element.presented = true;
    await settle();
    expect(page.calls("openclaw.setup.welcome.start")).toHaveLength(1);
  });
});
