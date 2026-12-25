import { computed } from "@angular/core";
import { chatInputOwnerForContext } from "@ui/app/chat-input-owner.ts";
import { loadChatComposerState } from "@ui/pages/chat/composer-draft-storage.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  gatewayHello,
  mockDocumentVisibility,
} from "../../../core/adapters/testing/gateway-fixture";
import { message, runningRow, saved } from "../live-events/testing/live-chat-fixture";
import { memoryStorage, SEND_METHODS } from "../send-engine/testing/chat-send-host";
import { SESSION_METHODS } from "../run-engine/testing/chat-run-host";
import {
  createPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  type OpenedPane,
  type PaneApplication,
} from "./testing/pane-state-fixture";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  resetChatThreadState();
  return () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  };
});

const HISTORY = ["chat.history", "chat.startup"];
const OTHER_KEY = "agent:main:other";

const texts = ({ pane }: OpenedPane) =>
  (pane.run.run().chatMessages ?? []).map(
    (entry) => (entry as ReturnType<typeof message>).content[0]?.text,
  );
const loaded = async (opened: OpenedPane) => {
  await vi.waitFor(() => expect(opened.pane.run.load().phase).toBe("committed"));
  await vi.waitFor(() => expect(opened.pane.composer.restored()).toBe(true));
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

const history = (key: string, sessionId: string, ...entries: unknown[]) => ({
  messages: entries,
  sessionId,
  sessionInfo: sessionRow({ key, sessionId, status: "done" }),
});

/** Two saved sessions, each with its own transcript. */
function createTwoSessions() {
  return createPaneApplication({
    rows: [
      sessionRow({ status: "done" }),
      sessionRow({ key: OTHER_KEY, sessionId: "session-2", status: "done" }),
    ],
    handlers: {
      "chat.history": ({ sessionKey }) =>
        sessionKey === OTHER_KEY
          ? history(OTHER_KEY, "session-2", saved("user", "Other question", 1))
          : history(SESSION_KEY, SESSION_ID, saved("user", "Main question", 1)),
    },
  });
}

/** A pane in the middle of a streamed reply, with a draft. */
async function openStreaming(app: PaneApplication, options?: Parameters<typeof app.openPane>[0]) {
  app.setRows([runningRow("run")]);
  app.handlers["chat.history"] = () => ({
    messages: [saved("user", "Question", 1)],
    sessionId: SESSION_ID,
    sessionInfo: runningRow("run"),
    inFlightRun: { runId: "run", text: "", startedAt: 1 },
  });
  const opened = app.openPane(options);
  await vi.waitFor(() => expect(opened.pane.run.run().chatRunId).toBe("run"));
  await loaded(opened);
  app.chat("run", "delta", { message: message("assistant", "Hel") });
  await vi.waitFor(() => expect(opened.pane.run.stream()).toBe("Hel"));
  opened.pane.composer.setDraft("Next question");
  app.request.mockClear();
  return opened;
}

describe("session switch", () => {
  it("adopts another name of the conversation without losing run, stream or draft", async () => {
    const app = createPaneApplication();
    const opened = await openStreaming(app);
    const { pane, host } = opened;

    expect(pane.openSession("main")).toBe("renamed");
    expect(host.sessionKey).toBe("main");
    opened.inputs.sessionKey = "main";

    expect(pane.run.run().chatRunId).toBe("run");
    expect(pane.run.stream()).toBe("Hel");
    expect(texts(opened)).toEqual(["Question"]);
    expect(pane.composer.draft()).toBe("Next question");
    app.chat("run", "delta", { message: message("assistant", "Hello") });
    await vi.waitFor(() => expect(pane.run.stream()).toBe("Hello"));

    expect(pane.openSession("main")).toBe("unchanged");

    // Older pages and live messages belong to the key that they were asked for with.
    await loaded(opened);
    expect(app.calls(...HISTORY).map(({ params }) => params["sessionKey"])).toEqual(["main"]);
    expect(app.calls("sessions.messages.subscribe").map(({ params }) => params["key"])).toEqual([
      "main",
    ]);
    expect(pane.run.run().chatRunId).toBe("run");
    expect(pane.run.stream()).toBe("Hello");
  });

  it("reads under the new name when it changes during the first read", async () => {
    const app = createTwoSessions();
    const answer = Promise.withResolvers<unknown>();
    const first = app.handlers["chat.history"]!;
    app.handlers["chat.history"] = () => answer.promise;
    const opened = app.openPane();
    await vi.waitFor(() => expect(app.calls(...HISTORY)).toHaveLength(1));

    app.handlers["chat.history"] = first;
    expect(opened.pane.openSession("main")).toBe("renamed");
    answer.resolve(history(SESSION_KEY, SESSION_ID));
    await loaded(opened);
    expect(app.calls(...HISTORY).map(({ params }) => params["sessionKey"])).toEqual([
      SESSION_KEY,
      "main",
    ]);
    expect(texts(opened)).toEqual(["Main question"]);
  });

  it("follows the key that the gateway gives the conversation, in one start", async () => {
    const app = createPaneApplication({ snapshot: { phase: "reconnecting", hello: null } });
    const canonical = vi.fn();
    const opened = app.openPane({
      sessionKey: "main",
      hooks: { onCanonicalSession: canonical },
    });
    expect(opened.host.sessionKey).toBe("main");
    opened.pane.composer.setDraft("Written offline");

    const hello = gatewayHello([...SESSION_METHODS, ...SEND_METHODS, "chat.history"]);
    app.reconnect({
      hello: {
        ...hello,
        snapshot: {
          sessionDefaults: {
            mainSessionKey: SESSION_KEY,
            mainKey: "main",
            defaultAgentId: "main",
          },
        } as typeof hello.snapshot,
      },
    });

    expect(opened.host.sessionKey).toBe(SESSION_KEY);
    expect(canonical).toHaveBeenCalledWith(SESSION_KEY);
    await loaded(opened);
    expect(app.calls(...HISTORY).map(({ params }) => params["sessionKey"])).toEqual([SESSION_KEY]);
    expect(opened.pane.composer.draft()).toBe("Written offline");
  });

  it("refuses another conversation and changes nothing", async () => {
    const app = createTwoSessions();
    const opened = app.openPane();
    await loaded(opened);
    opened.pane.composer.setDraft("For the main session");
    app.request.mockClear();

    expect(opened.pane.openSession(OTHER_KEY)).toBe("refused");
    expect(opened.pane.openSession("")).toBe("refused");

    expect(opened.host.sessionKey).toBe(SESSION_KEY);
    expect(texts(opened)).toEqual(["Main question"]);
    expect(opened.pane.composer.draft()).toBe("For the main session");
    await settle();
    expect(app.request).not.toHaveBeenCalled();
  });

  it("keeps two sessions apart while one of them is shown", async () => {
    const app = createTwoSessions();
    const main = app.openPane();
    await loaded(main);
    main.pane.composer.setDraft("Main draft");

    main.pane.setPresented(false);
    const other = app.openPane({ sessionKey: OTHER_KEY });
    await loaded(other);
    expect(texts(other)).toEqual(["Other question"]);
    expect(other.pane.composer.draft()).toBe("");
    other.pane.composer.setDraft("Other draft");
    app.chat("other-run", "delta", {
      sessionKey: OTHER_KEY,
      message: message("assistant", "For the other"),
    });
    await vi.waitFor(() => expect(other.pane.run.stream()).toBe("For the other"));
    expect(main.pane.run.stream()).toBeNull();
    expect(texts(main)).toEqual(["Main question"]);

    other.pane.setPresented(false);
    main.pane.setPresented(true);
    expect(main.pane.composer.draft()).toBe("Main draft");
    expect(other.pane.composer.draft()).toBe("Other draft");
  });

  it("shows the draft and the transcript at once when a session is opened again", async () => {
    const app = createTwoSessions();
    const first = app.openPane();
    await loaded(first);
    first.pane.composer.setDraft("Unfinished thought");
    first.close();

    const answer = Promise.withResolvers<unknown>();
    app.handlers["chat.history"] = () => answer.promise;
    const applied = vi.fn();
    const hydrate = vi.fn();
    const again = app.openPane({ onSnapshotApplied: applied, hydrateSnapshot: hydrate });
    expect(texts(again)).toEqual(["Main question"]);
    expect(applied).toHaveBeenCalledOnce();
    expect(hydrate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(again.pane.composer.restored()).toBe(true));
    expect(again.pane.composer.draft()).toBe("Unfinished thought");

    answer.resolve(
      history(
        SESSION_KEY,
        SESSION_ID,
        saved("user", "Main question", 1),
        saved("assistant", "Answer", 2),
      ),
    );
    await vi.waitFor(() => expect(texts(again)).toEqual(["Main question", "Answer"]));
  });

  it("asks for a stored transcript when none is in memory", () => {
    const hydrate = vi.fn();
    const { host } = createTwoSessions().openPane({ hydrateSnapshot: hydrate });
    expect(hydrate).toHaveBeenCalledExactlyOnceWith(host, SESSION_KEY, expect.any(Function));
  });

  it("applies what another pane left for the session after the stored draft", async () => {
    const app = createPaneApplication();
    const stored = app.openPane();
    await loaded(stored);
    stored.pane.composer.setDraft("Stored");
    stored.close();

    const pending = ["Handed over"];
    const { pane } = app.openPane({
      takeHandoff: (host) => {
        const draft = pending.shift();
        return draft === undefined ? undefined : () => host.handleChatDraftChange(draft, []);
      },
    });
    expect(pane.composer.draft()).toBe("Handed over");
    pending.push("From a fork");
    pane.openSession(SESSION_KEY);
    expect(pane.composer.draft()).toBe("From a fork");
  });

  it("prefers the draft of the link", () => {
    const { pane } = createPaneApplication().openPane({ draft: "From the link" });
    expect(pane.composer.draft()).toBe("From the link");
  });

  it("hands staged files to the next pane of the session, unless they were discarded", async () => {
    const app = createPaneApplication();
    const file = { id: "file-1", mimeType: "text/plain", fileName: "notes.txt" };
    const first = app.openPane();
    await loaded(first);
    first.pane.composer.setAttachments([file]);
    first.close();

    const second = app.openPane();
    expect(second.pane.composer.attachments().map(({ id }) => id)).toEqual(["file-1"]);
    second.pane.attachments.discardAttachments();
    expect(second.pane.composer.attachments()).toEqual([]);
    second.close();
    expect(app.openPane().pane.composer.attachments()).toEqual([]);
  });
});

describe("reconnect", () => {
  it("resumes the reply and sends what was queued offline once", async () => {
    const app = createPaneApplication();
    const opened = await openStreaming(app);
    const { pane } = opened;

    app.disconnect();
    expect(pane.runActivity()).toBeNull();
    expect(pane.run.run().chatRunId).toBe("run");
    await pane.send.submit();
    expect(pane.outbox.queue().map(({ text }) => text)).toEqual(["Next question"]);
    expect(pane.composer.draft()).toBe("");

    app.handlers["chat.history"] = () => ({
      messages: [saved("user", "Question", 1)],
      sessionId: SESSION_ID,
      sessionInfo: runningRow("run"),
      inFlightRun: { runId: "run", text: "Hello again", startedAt: 1 },
    });
    app.reconnect();
    await vi.waitFor(() => expect(pane.run.stream()).toBe("Hello again"));
    expect(pane.runActivity()).toMatchObject({ agentId: "main" });
    expect(app.calls("chat.send")).toEqual([]);

    const done = sessionRow({ updatedAt: 3, lastRunId: "run", status: "done" });
    app.setRows([done]);
    app.handlers["chat.history"] = () => ({
      messages: [saved("user", "Question", 1), saved("assistant", "Hello again", 2, "run")],
      sessionId: SESSION_ID,
      sessionInfo: done,
    });
    app.chat("run", "final", { message: message("assistant", "Hello again") });
    app.emit("sessions.changed", { sessionKey: SESSION_KEY, session: done });
    await vi.waitFor(() => expect(app.calls("chat.send")).toHaveLength(1));
    expect(app.calls("chat.send")[0]?.params).toMatchObject({ message: "Next question" });
    await settle();
    expect(app.calls("chat.send")).toHaveLength(1);
  });

  it("saves the draft before it sends queued messages", async () => {
    const app = createPaneApplication();
    const drafts: string[] = [];
    const { pane, host } = app.openPane({
      hooks: {
        beforeOutboxRecovery: () =>
          drafts.push(
            loadChatComposerState(
              { settings: app.gateway.connection, client: app.gateway.snapshot.client },
              SESSION_KEY,
            ).snapshot?.draft ?? "",
          ),
      },
    });
    await vi.waitFor(() => expect(pane.composer.restored()).toBe(true));
    app.disconnect();
    host.chatMessage = "Not saved yet";
    app.reconnect();
    expect(drafts.at(-1)).toBe("Not saved yet");
  });

  it("brings a hidden pane up to date by the time it is shown", async () => {
    const app = createTwoSessions();
    const opened = app.openPane();
    await loaded(opened);
    opened.pane.setPresented(false);
    app.disconnect();
    app.handlers["chat.history"] = () =>
      history(
        SESSION_KEY,
        SESSION_ID,
        saved("user", "Main question", 1),
        saved("assistant", "While away", 2),
      );
    app.reconnect();
    opened.pane.setPresented(true);
    await vi.waitFor(() => expect(texts(opened)).toEqual(["Main question", "While away"]));
    expect(opened.pane.run.load().phase).toBe("committed");
  });

  it("starts over for another account", async () => {
    const app = createPaneApplication();
    const changed = vi.fn();
    const opened = await openStreaming(app, { hooks: { onClientChanged: changed } });
    const next = app.createClient();
    app.handlers["chat.history"] = () =>
      history(SESSION_KEY, "session-9", saved("user", "Of the other account", 1));
    app.setRows([sessionRow({ sessionId: "session-9", status: "done" })]);

    app.publish({ client: next });

    expect(opened.host.client).toBe(next);
    expect(changed).toHaveBeenCalledWith(next);
    expect(opened.pane.attachments.attachmentOwner()).toBe(next);
    expect(opened.pane.run.run().chatRunId).toBeNull();
    await vi.waitFor(() => expect(texts(opened)).toEqual(["Of the other account"]));
  });
});

describe("refresh", () => {
  it("reads the transcript again and keeps the draft", async () => {
    const app = createTwoSessions();
    const opened = app.openPane();
    await loaded(opened);
    app.request.mockClear();
    app.handlers["chat.history"] = () =>
      history(
        SESSION_KEY,
        SESSION_ID,
        saved("user", "Main question", 1),
        saved("assistant", "New", 2),
      );

    await opened.pane.run.refresh();
    expect(texts(opened)).toEqual(["Main question", "New"]);
    expect(app.calls(...HISTORY)).toHaveLength(1);
  });

  it("reports a failed read and recovers", async () => {
    const app = createPaneApplication();
    const opened = app.openPane();
    await loaded(opened);
    app.handlers["chat.history"] = () => {
      throw new Error("disk is full");
    };
    await opened.pane.run.refresh();
    expect(opened.pane.run.load()).toMatchObject({ phase: "failed", loading: false });
    expect(opened.pane.run.load().message).toContain("disk is full");

    app.handlers["chat.history"] = () => history(SESSION_KEY, SESSION_ID);
    await opened.pane.run.refresh();
    expect(opened.pane.run.load()).toMatchObject({ phase: "committed", message: null });
  });

  it("follows the approvals that the application knows", () => {
    const app = createPaneApplication();
    const { host } = app.openPane();
    const approval = {
      id: "approval-1",
      kind: "exec",
      request: { command: "ls", sessionKey: SESSION_KEY, agentId: "main" },
      createdAtMs: 1,
      expiresAtMs: Number.MAX_SAFE_INTEGER,
    };
    host.chatRunId = "run";
    host.waitingApprovalStatuses?.set("approval-1", { runId: "run" });
    app.overlays.publish({ approvalQueue: [approval] });
    expect(host.waitingApprovalStatuses?.get("approval-1")).toMatchObject({
      observedInSnapshot: true,
    });
    app.overlays.publish({ approvalQueue: [] });
    expect(host.waitingApprovalStatuses?.size).toBe(0);
  });

  it("lets a computed follow the errors on the host", () => {
    const { pane, host } = createPaneApplication().openPane();
    const shown = computed(() => host.lastError);
    expect(shown()).toBeNull();
    host.setRecoverableChatError("Could not archive the session");
    expect(shown()).toBe("Could not archive the session");
    expect(pane.run.errors().lastError).toBe(shown());
    host.lastError = null;
    expect(shown()).toBeNull();
  });

  it("sends the queue again when the application finished the first turn elsewhere", async () => {
    const app = createPaneApplication();
    const opened = app.openPane();
    await loaded(opened);
    app.request.mockClear();
    app.placementStartup.publish(undefined);
    await settle();
    expect(app.calls("chat.send")).toEqual([]);
    expect(opened.pane.run.load().phase).toBe("committed");
  });
});

describe("publication of a run", () => {
  it("shows streamed text once per frame, and the start and end of a run at once", async () => {
    const { pane, host } = createPaneApplication().openPane();
    const seen: (string | null)[] = [];
    const shown = computed(() => {
      const text = pane.run.stream();
      seen.push(text);
      return text;
    });
    const write = (text: string) =>
      chatRunPresentation(host).batch(() => (host.chatStream = text), "animation-frame");
    expect(shown()).toBeNull();

    chatRunPresentation(host).batch(() => (host.chatRunId = "run"));
    expect(pane.run.run().chatRunId).toBe("run");
    write("Hel");
    write("Hello");
    expect(host.chatStream).toBe("Hello");
    expect(shown()).toBeNull();
    await vi.waitFor(() => expect(shown()).toBe("Hello"));
    expect(seen).toEqual([null, "Hello"]);

    write("Hello world");
    chatRunPresentation(host).batch(() => {
      host.chatStream = null;
      host.chatRunId = null;
    });
    expect(shown()).toBeNull();
    expect(pane.run.run().chatRunId).toBeNull();
    await settle();
    expect(shown()).toBeNull();
    expect(seen).toEqual([null, "Hello", null]);
  });
});

describe("presentation", () => {
  it("reads nothing while hidden and catches up when it is shown", async () => {
    const app = createPaneApplication();
    const resumed = vi.fn();
    const suspended = vi.fn();
    const opened = await openStreaming(app, {
      onReadsResumed: resumed,
      onReadsSuspended: suspended,
    });
    const { pane } = opened;

    pane.setPresented(false);
    expect(suspended).toHaveBeenCalledOnce();
    expect(pane.presented()).toBe(false);
    await settle();
    expect(app.calls(...HISTORY)).toEqual([]);
    expect(pane.composer.draft()).toBe("Next question");

    const done = sessionRow({ updatedAt: 3, lastRunId: "run", status: "done" });
    app.setRows([done]);
    app.handlers["chat.history"] = () => ({
      messages: [saved("user", "Question", 1), saved("assistant", "Hello", 2, "run")],
      sessionId: SESSION_ID,
      sessionInfo: done,
    });
    pane.setPresented(true);
    pane.setPresented(true);
    expect(resumed).toHaveBeenCalledOnce();
    await expect(resumed.mock.calls[0]![0]).resolves.toBe(true);
    expect(texts(opened)).toEqual(["Question", "Hello"]);
    expect(app.calls(...HISTORY)).toHaveLength(1);
  });

  it("stops reading with the document and shows what was streamed until then", async () => {
    const app = createPaneApplication();
    const setVisibility = mockDocumentVisibility();
    const resumed = vi.fn();
    const suspended = vi.fn();
    const { pane, host } = await openStreaming(app, {
      onReadsResumed: resumed,
      onReadsSuspended: suspended,
    });
    app.chat("run", "delta", { message: message("assistant", "Hello") });

    setVisibility("hidden");
    expect(pane.run.stream()).toBe("Hello");
    expect(host.chatMetadataIsPresented?.()).toBe(false);
    expect(suspended).toHaveBeenCalledOnce();
    setVisibility("visible");
    expect(resumed).toHaveBeenCalledOnce();
    expect(host.chatMetadataIsPresented?.()).toBe(true);

    // A hidden pane does not follow the document.
    pane.setPresented(false);
    setVisibility("hidden");
    setVisibility("visible");
    expect(suspended).toHaveBeenCalledTimes(2);
    expect(resumed).toHaveBeenCalledOnce();
  });

  it("closes previews and Talk when it is hidden", async () => {
    const app = createPaneApplication();
    const { pane, host } = app.openPane();
    const release = vi.fn();
    host.imageLightbox = { src: "https://example.test/a.png", title: "A", release };
    host.sidebarContent = { kind: "markdown", content: "Note" };
    host.realtimeTalk.update({ realtimeTalkActive: true, realtimeTalkStatus: "listening" });
    expect(pane.talk.view()).toMatchObject({ realtimeTalkActive: true });

    pane.setPresented(false);
    expect(host.imageLightbox).toBeNull();
    expect(release).toHaveBeenCalledOnce();
    expect(host.sidebarContent).toBeNull();
    expect(pane.talk.view()).toMatchObject({
      realtimeTalkActive: false,
      realtimeTalkStatus: "idle",
    });
  });

  it("is active only while its region owns the input", () => {
    const app = createPaneApplication();
    const { pane, inputs } = app.openPane();
    expect(pane.active()).toBe(true);
    const owner = chatInputOwnerForContext(app.context);
    owner.claim("dock");
    expect(pane.active()).toBe(false);
    owner.claim("page");
    expect(pane.active()).toBe(true);
    inputs.selected = false;
    pane.selectionChanged();
    expect(pane.host.autoRetryRunId).toBeUndefined();
  });

  it("passes the draft to the dock and back", async () => {
    const app = createPaneApplication();
    const page = app.openPane();
    await loaded(page);
    page.pane.composer.setDraft("Written on the page");

    const dock = app.openPane({ inputRegion: () => "dock", paneId: "dock" });
    chatInputOwnerForContext(app.context).claim("dock");
    expect(dock.pane.composer.draft()).toBe("Written on the page");
    expect(page.pane.composer.draft()).toBe("");
    dock.pane.composer.setDraft("Changed in the dock");

    dock.close();
    expect(page.pane.composer.draft()).toBe("Changed in the dock");
  });
});

describe("disposal", () => {
  it("leaves no listener, read or stream behind and saves the draft", async () => {
    const app = createPaneApplication();
    // The gateway service of the page starts with its first pane, and stays.
    app.openPane().close();
    await settle();
    const before = app.listeners();
    const opened = await openStreaming(app);
    const { pane, host, element, dispatched } = opened;
    host.realtimeTalk.update({ realtimeTalkActive: true, realtimeTalkStatus: "listening" });
    const pending = Promise.withResolvers<unknown>();
    app.handlers["chat.history"] = () => pending.promise;
    void pane.run.refresh();
    await vi.waitFor(() => expect(app.calls(...HISTORY)).toHaveLength(1));
    const signals = app.request.mock.calls
      .filter(([method]) => HISTORY.includes(method))
      .map(([, , options]) => options?.signal);

    opened.close();

    expect(pane.alive()).toBe(false);
    await vi.waitFor(() => expect(app.listeners()).toEqual(before));
    expect(signals.every((signal) => signal?.aborted)).toBe(true);
    expect(host.realtimeTalk.snapshot.realtimeTalkActive).toBe(false);
    expect(loadChatComposerState(host, SESSION_KEY).snapshot?.draft).toBe("Next question");

    // Nothing that arrives later reaches the pane.
    app.request.mockClear();
    dispatched.length = 0;
    app.chat("run", "delta", { message: message("assistant", "Hello world") });
    app.disconnect();
    app.reconnect();
    app.placementStartup.publish(undefined);
    pane.setPresented(false);
    pane.setPresented(true);
    pane.selectionChanged();
    expect(pane.openSession("main")).toBe("refused");
    await settle();
    expect(app.calls(...HISTORY)).toEqual([]);
    expect(dispatched).toEqual([]);
    expect(element.isConnected).toBe(false);
  });

  it("can be created and destroyed without a connection", async () => {
    const app = createPaneApplication({
      snapshot: { phase: "stopped", client: null, hello: null },
    });
    app.openPane().close();
    await settle();
    const before = app.listeners();
    const { pane, close } = app.openPane({ sessionKey: "" });
    expect(pane.runActivity()).toBeNull();
    close();
    await vi.waitFor(() => expect(app.listeners()).toEqual(before));
  });
});
