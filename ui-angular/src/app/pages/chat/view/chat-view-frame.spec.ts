import { TestBed } from "@angular/core/testing";
import {
  COMMAND_PALETTE_OPEN_EVENT,
  commandPaletteOpenAttachments,
} from "@ui/components/command-palette-contract.ts";
import type { ChatQueueItem } from "@ui/lib/chat/chat-types.ts";
import { applyChatPendingInputs } from "@ui/pages/chat/chat-pending-inputs.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  registerChatAnnotationEditor,
  type ChatAnnotationEditorOptions,
} from "../../../chat/transcript/view/selection-popup";
import type { PaneChatProps } from "../pane";
import { createChatViewFrame } from "./chat-view-frame";
import { testAsyncQuestions } from "./testing/async-questions";
import {
  openChatView,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  settle,
  type ShownProps,
} from "./testing/chat-view-fixture";

type Startup = NonNullable<PaneChatProps["placementStartup"]>;

const queued = (more: Partial<ChatQueueItem> = {}): ChatQueueItem => ({
  id: "pending-send",
  sessionKey: "main",
  text: "Continue",
  createdAt: 1,
  ...more,
});
const initialTurn = queued({
  id: "initial",
  sendRunId: "initial",
  text: "Original prompt",
  createdAt: 2,
  sendState: "failed",
  sendError: "Worker setup failed",
});
const startup = (more: Partial<Startup> = {}): Startup => ({
  sessionKey: "main",
  phase: "failed",
  startedAt: 2,
  retryable: true,
  initialTurn,
  ...more,
});
const failureMessage = (runId: string) => ({
  role: "custom",
  customType: "run-failed-before-reply",
  display: true,
  timestamp: 1,
  content: "Usage limit reached",
  openclawRunError: { runId, summary: "Usage limit reached", summaryAsTitle: true },
  __openclaw: { id: `failure-${runId}`, seq: 1, runId },
});

describe("whether the transcript says that the agent works", () => {
  it.each([
    ["waiting-model", false],
    ["submitting", true],
    ["sending", true],
  ] as const)("a message that is %s: %s", async (sendState, working) => {
    const { view } = await openChatView({
      runActive: false,
      canAbort: false,
      stream: null,
      queue: [queued({ sessionKey: SESSION_KEY, sendState, sendSubmittedAtMs: 1 })],
    });
    expect(view.frame.transcriptProps().runWorking).toBe(working);
  });

  it("counts a session that is starting, not one that failed to", async () => {
    const { view, show } = await openChatView({
      placementStartup: startup({ phase: "provisioning", startedAt: 42 }),
      loading: true,
    });
    expect(view.frame.transcriptProps()).toMatchObject({
      runWorking: true,
      loading: false,
      streamStartedAt: 42,
      initialTurnId: "initial",
    });
    show({ placementStartup: startup(), loading: true });
    expect(view.frame.transcriptProps()).toMatchObject({ runWorking: false, loading: true });
  });

  it.each([
    ["waiting_for_model", { fallbackWaiting: true, runFinishing: false }],
    ["starting_model", { fallbackWaiting: true, runFinishing: false }],
    ["finishing", { fallbackWaiting: false, runFinishing: true, runFinalizing: true }],
    ["answer", { fallbackWaiting: false, runFinishing: false }],
  ] as const)("follows the phase %s of the run", async (phase, expected) => {
    const { view } = await openChatView({
      runActive: true,
      runId: "run-1",
      startupStatus: { state: "status", runId: "run-1", phase },
    });
    expect(view.frame.transcriptProps()).toMatchObject(expected);
  });

  it("says that a removed workspace is being restored", async () => {
    const startupStatus = {
      state: "status",
      runId: "run-1",
      phase: "preparing_workspace",
    } as const;
    const { view, show } = await openChatView({ startupStatus, selectedSession: sessionRow({}) });
    const ordinary = view.frame.transcriptProps().startupLabel;
    show({ startupStatus, selectedSession: sessionRow({ worktreeState: "removed-fresh" }) });
    expect(view.frame.transcriptProps().startupLabel).toMatch(/restor/iu);
    expect(view.frame.transcriptProps().startupLabel).not.toBe(ordinary);
  });
});

describe("the first message of a session that is starting", () => {
  it("keeps the queue the same across fresh statuses, not across a changed message", async () => {
    const queue = [queued({ id: "later" })];
    const { view, show } = await openChatView({ queue, placementStartup: startup() });
    const first = view.frame.transcriptProps().queue;
    expect(first?.map(({ id }) => id)).toEqual(["later", "initial"]);
    show({ queue, placementStartup: { ...startup() } });
    expect(view.frame.transcriptProps().queue).toBe(first);
    show({ queue, placementStartup: startup({ initialTurn: { ...initialTurn } }) });
    expect(view.frame.transcriptProps().queue).not.toBe(first);
    show({ queue: [...queue], placementStartup: startup() });
    expect(view.frame.transcriptProps().queue).not.toBe(first);
    show({ queue });
    expect(view.frame.transcriptProps().queue).toBe(queue);
  });

  it("can be tried again while ordinary sending is held", async () => {
    const retry = vi.fn();
    const discard = vi.fn();
    const state = {
      canSend: false,
      placementStartup: startup(),
      onRetrySessionPlacementStartup: retry,
      onDiscardSessionPlacementStartup: discard,
      onQueueRetry: vi.fn(),
    };
    const { view, show } = await openChatView({ ...state, connected: true });
    const { queuedMessageAction, onRetryQueuedMessage } = view.frame.transcriptProps();
    expect(queuedMessageAction).toEqual({
      id: "initial",
      waitingForPlacement: true,
      onAction: retry,
      onDiscard: discard,
    });
    expect(onRetryQueuedMessage).toBeUndefined();
    show({ ...state, connected: false, canSend: true });
    expect(view.frame.transcriptProps().queuedMessageAction).toMatchObject({
      onAction: undefined,
      onDiscard: discard,
    });
    expect(view.frame.transcriptProps().onRetryQueuedMessage).toBeUndefined();
    show({ ...state, connected: true, canSend: true });
    expect(view.frame.transcriptProps().onRetryQueuedMessage).toBe(state.onQueueRetry);
  });
});

describe("messages that wait in the gateway", () => {
  const input = (more: Record<string, unknown> = {}) => ({
    id: "retained-input",
    runId: "retained-run",
    acceptedAt: 100,
    state: "queued" as const,
    message: {
      role: "user",
      content: "Check the deployment notes",
      timestamp: 100,
      idempotencyKey: "retained-run:user",
    },
    ...more,
  });

  it("hides only the local copy of a message that the gateway has", async () => {
    const queue = ["before", "retained", "new"].map((id, index) =>
      queued({
        id,
        text: "Check the deployment notes",
        createdAt: 100 + index,
        sendRunId: `${id}-run`,
        sendState: "waiting-reconnect",
      }),
    );
    const { view, host } = await openChatView({ messages: [], queue });
    applyChatPendingInputs(host, { total: 1, items: [input()] });
    await settle();
    expect(view.frame.displayQueue().map(({ id }) => id)).toEqual(["before", "new"]);
    expect(queue).toHaveLength(3);
  });

  it.each([
    [{ kind: "document", label: "installation.pdf", url: "/media/installation.pdf" }, "attachment"],
    [{ kind: "video", label: "walkthrough.mp4", code: "file-not-found" }, "attachment_error"],
  ])("names a queued attachment without text (%o)", async (attachment, type) => {
    const { view, host } = await openChatView();
    applyChatPendingInputs(host, {
      total: 1,
      items: [input({ queued: true, message: { role: "user", content: [{ type, attachment }] } })],
    });
    await settle();
    expect(view.frame.displayQueue().map(({ text }) => text)).toEqual([attachment.label]);
  });

  it("can be dismissed or moved forward only with the right to and a connection", async () => {
    const allowed = { canDismissPendingInputs: true, canSteerNow: true };
    const { view, show } = await openChatView(allowed);
    const { onDismissPendingInput, onSteerNow } = view.frame.transcriptProps();
    expect(onDismissPendingInput).toBeTypeOf("function");
    expect(onSteerNow).toBeTypeOf("function");
    for (const denied of [
      { canDismissPendingInputs: false, canSteerNow: false },
      { ...allowed, connected: false },
      { ...allowed, historyState: undefined },
    ]) {
      show(denied);
      expect(view.frame.transcriptProps()).toMatchObject({
        onDismissPendingInput: undefined,
        onSteerNow: undefined,
      });
    }
  });

  it("dismisses one through the gateway and hides it at once", async () => {
    const dismiss = vi.fn(() => ({ runIds: [], dismissedIds: ["retained-input"], missingIds: [] }));
    const { view, host } = await openChatView(
      { canDismissPendingInputs: true },
      { handlers: { "chat.pendingInputs.dismiss": dismiss } },
    );
    applyChatPendingInputs(host, { total: 1, items: [input({ state: "interrupted" })] });
    await settle();
    expect(view.frame.transcriptProps().pendingInputs).toHaveLength(1);
    view.frame.transcriptProps().onDismissPendingInput?.("retained-input");
    TestBed.tick();
    expect(view.frame.transcriptProps().pendingInputs).toEqual([]);
    await settle();
    expect(dismiss).toHaveBeenCalledOnce();
    expect(dismiss.mock.calls[0]).toMatchObject([
      { sessionKey: SESSION_KEY, sessionId: SESSION_ID, inputIds: ["retained-input"] },
    ]);
    expect(view.frame.transcriptProps().pendingInputs).toEqual([]);
  });
});

describe("a message that waits for the end of a run", () => {
  it("is asked of the gateway to go on now", async () => {
    const steer = vi.fn(() => ({}));
    const { view, host } = await openChatView(
      { canSteerNow: true },
      { handlers: { "chat.steerNow": steer } },
    );
    applyChatPendingInputs(host, { total: 0, items: [] });
    await settle();
    view.frame.transcriptProps().onSteerNow?.("retained-run");
    await settle();
    expect(steer).toHaveBeenCalledOnce();
    expect(steer.mock.calls[0]).toMatchObject([
      { sessionKey: SESSION_KEY, sessionId: SESSION_ID, runId: "retained-run" },
    ]);
  });
});

describe("failures", () => {
  const usageLimit = {
    kind: "chatgpt_consumer_usage_limit",
    runId: "run-1",
    summary: "Usage limit reached",
  } as const;

  it("shows a run error until the transcript has recorded it", async () => {
    const { view, show } = await openChatView({ runError: usageLimit, messages: [] });
    expect(view.frame.failureReceipt()).toBeUndefined();
    expect(view.frame.transcriptProps().fallbackRunError).toEqual(usageLimit);
    show({ runError: usageLimit, messages: [failureMessage("run-1")] });
    expect(view.frame.failureReceipt()).toMatchObject({ runId: "run-1" });
    expect(view.frame.transcriptProps().fallbackRunError).toBeUndefined();
    show({ runError: { ...usageLimit, runId: "run-2" }, messages: [failureMessage("run-1")] });
    expect(view.frame.failureReceipt()).toBeUndefined();
    expect(view.frame.transcriptProps().fallbackRunError).toMatchObject({ runId: "run-2" });
  });

  it("explains a usage limit once by itself, and again from its message", async () => {
    const { view, show } = await openChatView({ runError: usageLimit, messages: [] });
    const details = (runId: string) => view.frame.transcriptProps().readUsageLimitDetails?.(runId);
    expect(view.usageLimitOpen()).toBe(true);
    view.usageLimit.close();
    expect(view.usageLimitOpen()).toBe(false);
    show({ runError: usageLimit, messages: [failureMessage("run-1")] });
    expect(view.usageLimitOpen()).toBe(false);
    expect(details("run-other")).toBeUndefined();
    details("run-1")?.();
    expect(view.usageLimitOpen()).toBe(true);
    view.usageLimit.close();
    show({ runError: { ...usageLimit, runId: "run-2" } });
    expect(view.usageLimitOpen()).toBe(true);
    show({ runError: null });
    expect(view.usageLimitOpen()).toBe(false);
  });

  it("leaves out the row of a workspace conflict while its notice is there", async () => {
    const conflict = {
      role: "custom",
      customType: "cloud-workspace-conflict",
      details: { paths: ["a.ts"], stagedResultRef: "refs/openclaw/worker-results/claim-1" },
    };
    const messages = [conflict, { role: "user", content: "Hello" }];
    const workspaceConflict = {
      paths: ["a.ts"],
      stagedResultRef: "refs/openclaw/worker-results/claim-1",
      totalCount: 1,
    };
    const { view, show } = await openChatView({ messages, workspaceConflict });
    expect(view.frame.transcriptProps().messages).toEqual([messages[1]]);
    show({ messages, workspaceConflict: undefined });
    expect(view.frame.transcriptProps().messages).toBe(messages);
  });
});

describe("selected text", () => {
  const selection = { text: "Selected words", messageId: "m-1", start: 0, end: 14 };
  const anchor = new DOMRect(1, 2, 3, 4);

  function editor() {
    const opened: ChatAnnotationEditorOptions[] = [];
    onTestFinished(
      registerChatAnnotationEditor(async () => (options) => {
        opened.push(options);
        return true;
      }),
    );
    return opened;
  }

  it("becomes a comment on the next message, and the composer gets the focus", async () => {
    const opened = editor();
    const onAttachmentsChange = vi.fn(() => true);
    const page = await openChatView({
      canSend: true,
      suggestionComposer: false,
      onAttachmentsChange,
    });
    const { composer } = page.mount();
    page.view.frame.transcriptProps().onAddToChat?.(selection, anchor);
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0]).toMatchObject({ comment: "", selectionAnchor: { selection } });
    expect(await opened[0]?.onSave("Why?")).toBe(true);
    expect(onAttachmentsChange).toHaveBeenCalledWith([
      expect.objectContaining({
        selectionAnnotation: expect.objectContaining({ text: "Selected words", comment: "Why?" }),
      }),
    ]);
    expect(document.activeElement).toBe(composer);
  });

  it("drops a comment that was written for another conversation", async () => {
    const opened = editor();
    const onAttachmentsChange = vi.fn(() => true);
    const state = { canSend: true, suggestionComposer: false, onAttachmentsChange };
    const { view, show } = await openChatView(state);
    view.frame.transcriptProps().onAddToChat?.(selection, anchor);
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    show({ ...state, sessionKey: "agent:main:other" });
    expect(await opened[0]?.onSave("Why?")).toBe(true);
    expect(onAttachmentsChange).not.toHaveBeenCalled();
  });

  it("goes to the side chat without a change here", async () => {
    const opened = editor();
    const onAttachmentsChange = vi.fn(() => true);
    const onSideChatSelection = vi.fn(async () => true);
    const { view } = await openChatView({
      canSend: true,
      suggestionComposer: false,
      onAttachmentsChange,
      onSideChatSelection,
    });
    view.frame.transcriptProps().onCompanionSelection?.(selection, anchor);
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    expect(opened[0]?.sideChat).toBe(true);
    expect(await opened[0]?.onSave("Explain")).toBe(true);
    expect(onSideChatSelection).toHaveBeenCalledWith(
      expect.objectContaining({ text: "Selected words", comment: "Explain" }),
    );
    expect(onAttachmentsChange).not.toHaveBeenCalled();
  });

  it("goes to the assistant beside the transcript when that is open", async () => {
    const opened = editor();
    const stage = vi.fn(() => true);
    const resolveHomeSelection = vi.fn((node?: Node | null) => (node ? stage : undefined));
    const assistantDock = { homeOpen: true, resolveHomeSelection, subscribe: () => () => {} };
    const { view } = await openChatView(
      { canSend: true, suggestionComposer: false },
      { context: { assistantDock } },
    );
    const resolve = view.frame.transcriptProps().resolveHomeAgentSelection;
    expect(resolve?.()).toBeUndefined();
    const source = document.createElement("p");
    resolve?.(source)?.(selection, anchor);
    expect(resolveHomeSelection).toHaveBeenLastCalledWith(source);
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    expect(await opened[0]?.onSave("Look")).toBe(true);
    expect(stage).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "Selected words",
        comment: "Look",
        sessionKey: view.props().sessionKey,
      }),
    );
  });

  it("starts a new session with the text attached", async () => {
    const { view } = await openChatView({ canSend: false });
    const attachments: unknown[] = [];
    const open = (event: Event) => attachments.push(...commandPaletteOpenAttachments(event));
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, open);
    onTestFinished(() => window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, open));
    view.frame.transcriptProps().onNewSessionSelection?.(selection);
    expect(attachments).toEqual([
      expect.objectContaining({
        selectionAnnotation: expect.objectContaining({ text: "Selected words", comment: "" }),
      }),
    ]);
  });

  it("of a widget is commented only while that widget and its right are there", async () => {
    const opened = editor();
    const onAttachmentsChange = vi.fn(() => true);
    const state = { canSend: true, suggestionComposer: false, onAttachmentsChange };
    const { view, show } = await openChatView(state);
    const owner = new AbortController();
    let shown = true;
    const widget = { signal: owner.signal, current: () => shown, onCancel: vi.fn() };
    const comment = async () => {
      const count = opened.length;
      view.frame.transcriptProps().onAddToChat?.(selection, anchor, widget);
      await vi.waitFor(() => expect(opened).toHaveLength(count + 1));
      return opened[count];
    };

    const first = await comment();
    expect(first?.selectionAnchor).toBeUndefined();
    first?.onCancel?.();
    expect(widget.onCancel).toHaveBeenCalledOnce();
    expect(await first?.onSave("Why?")).toBe(true);
    expect(onAttachmentsChange).toHaveBeenCalledOnce();

    const afterDenial = await comment();
    show({ ...state, canSend: false });
    expect(await afterDenial?.onSave("Why?")).toBe(true);
    show(state);
    const afterReplacement = await comment();
    shown = false;
    expect(await afterReplacement?.onSave("Why?")).toBe(true);
    shown = true;
    const afterRemoval = await comment();
    owner.abort();
    expect(afterRemoval?.readSignal?.aborted).toBe(true);
    expect(await afterRemoval?.onSave("Why?")).toBe(true);
    expect(onAttachmentsChange).toHaveBeenCalledOnce();
  });

  it.each([{ canSend: false }, { canSend: true, suggestionComposer: true }])(
    "cannot be commented where the user cannot write (%o)",
    async (state) => {
      const { view } = await openChatView(state);
      expect(view.frame.transcriptProps()).toMatchObject({
        onAddToChat: undefined,
        onCompanionSelection: undefined,
        resolveHomeAgentSelection: undefined,
        canResend: false,
      });
      expect(view.frame.transcriptProps().onNewSessionSelection).toBeTypeOf("function");
    },
  );
});

describe("the whole conversation", () => {
  const drag = (type: string, types = ["Files"], files: File[] = []) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", {
      value: { types, files, items: [], dropEffect: "none" },
    });
    return event as DragEvent;
  };

  it("keeps the drop overlay stable across nested elements and new props", async () => {
    const state = { canSend: true, suggestionComposer: false };
    const { view, show } = await openChatView(state);
    const section = document.createElement("section");
    const { onDragenter, onDragleave } = view.frame.attachmentDropHandlers;
    section.addEventListener("dragenter", onDragenter);
    section.addEventListener("dragleave", onDragleave);
    const active = () => section.hasAttribute("data-attachment-drop-active");
    section.dispatchEvent(drag("dragenter"));
    section.dispatchEvent(drag("dragenter"));
    show({ ...state, draft: "changed" });
    section.dispatchEvent(drag("dragleave"));
    expect(active()).toBe(true);
    section.dispatchEvent(drag("dragleave"));
    expect(active()).toBe(false);
    section.dispatchEvent(drag("dragenter", ["application/x-openclaw-session"]));
    expect(active()).toBe(false);
  });

  it("cancels a drop of something else outside the textarea only", async () => {
    const { view } = await openChatView({ canSend: true });
    const section = document.createElement("section");
    const textarea = section.appendChild(document.createElement("textarea"));
    section.addEventListener("drop", view.frame.attachmentDropHandlers.onDrop);
    const outside = drag("drop", ["text/uri-list"]);
    section.dispatchEvent(outside);
    expect(outside.defaultPrevented).toBe(true);
    const inside = drag("drop", ["text/uri-list"]);
    textarea.dispatchEvent(inside);
    expect(inside.defaultPrevented).toBe(false);
  });

  it("attaches a dropped file, and ends the overlay", async () => {
    const page = await openChatView();
    const section = document.createElement("section");
    const { onDragenter, onDrop } = page.view.frame.attachmentDropHandlers;
    section.addEventListener("dragenter", onDragenter);
    section.addEventListener("drop", onDrop);
    const drop = () => {
      const file = new File(["notes"], "notes.txt", { type: "text/plain" });
      const event = drag("drop", ["Files"], [file]);
      section.dispatchEvent(event);
      return event;
    };
    section.dispatchEvent(drag("dragenter"));
    expect(section.hasAttribute("data-attachment-drop-active")).toBe(true);
    expect(drop().defaultPrevented).toBe(true);
    expect(section.hasAttribute("data-attachment-drop-active")).toBe(false);
    await vi.waitFor(() =>
      expect(page.view.props().attachments).toMatchObject([{ fileName: "notes.txt" }]),
    );
    page.show({ canSend: false });
    drop();
    await settle();
    expect(page.view.props().attachments).toHaveLength(1);
  });

  it("opens a clicked image with the request that it began", async () => {
    const onOpenImage = vi.fn();
    const item = { src: "data:image/png;base64,cG5n", title: "Preview" };
    const { view, show } = await openChatView({ onOpenImage, onRequestOpenImage: () => 7 });
    view.frame.openImage(item);
    expect(onOpenImage).toHaveBeenLastCalledWith(item, 7);
    view.frame.transcriptProps().onOpenImage?.(item);
    expect(onOpenImage).toHaveBeenLastCalledWith(item);
    show({ onOpenImage, onRequestOpenImage: undefined });
    view.frame.openImage(item);
    expect(onOpenImage).toHaveBeenLastCalledWith(item);
  });

  it("gives the answers of the transcript to the pane that is shown", async () => {
    const onAsyncQuestionSubmit = vi.fn(async () => true);
    const { view } = await openChatView({ onAsyncQuestionSubmit });
    const { paneId } = view.props();
    const context = getTranscriptState(paneId).transcriptRenderContext;
    expect(context.onAsyncQuestionSubmit).toBe(onAsyncQuestionSubmit);
    expect(context.onAsyncQuestionDiscard).toBeTypeOf("function");
  });

  it("is empty only without messages, a run, an error and anything that waits", async () => {
    const empty: ShownProps = {
      messages: [],
      toolMessages: [],
      streamSegments: [],
      stream: null,
      queue: [],
      runActive: false,
      canAbort: false,
      runError: null,
      placementStartup: null,
    };
    const { view, show } = await openChatView(empty);
    expect(view.frame.transcriptEmpty()).toBe(true);
    for (const content of [
      { messages: [{ role: "user", content: "Hello" }] },
      { stream: "Hel" },
      { queue: [queued()] },
      { runError: { summary: "Failed" } },
      { placementStartup: startup() },
    ] satisfies ShownProps[]) {
      show({ ...empty, ...content });
      expect(view.frame.transcriptEmpty()).toBe(false);
    }
  });

  it("follows streamed words without a new set of props", async () => {
    const { host, injector, pane } = await openChatView();
    host.chatRunId = "run-1";
    host.chatStream = "Streamed";
    TestBed.tick();
    const props = pane.chatProps();
    const { transcriptProps } = injector.runInContext(() =>
      createChatViewFrame({
        props: () => props,
        asyncQuestions: testAsyncQuestions(() => props),
        focusComposer: () => {},
      }),
    );
    // The adapters read their owners again when they subscribe.
    TestBed.tick();
    const before = transcriptProps();
    host.chatStream = "Streamed words";
    TestBed.tick();
    expect(transcriptProps()).toBe(before);
    expect(before.stream).toBe("Streamed words");
  });
});
