import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { IDBFactory } from "fake-indexeddb";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { message, saved } from "./live-events/testing/live-chat-fixture";
import { SESSION_KEY, sessionRow } from "./pane/testing/pane-core-fixture";
import { memoryStorage } from "./send-engine/testing/chat-send-host";
import { openChatPage } from "./testing/chat-page-fixture";

const OTHER_UUID = "12345678-90ab-cdef-1234-567890abcdef";
const OTHER_KEY = `agent:main:dashboard:${OTHER_UUID}`;
const OTHER_LINK = "/chat/main/research-12345678";
const main = sessionRow({ status: "done", displayName: "Main" });
const other = sessionRow({
  key: OTHER_KEY,
  sessionId: "session-2",
  status: "done",
  displayName: "Research",
});
const now = Date.now();
const stored = (role: string, text: string, seq: number, runId?: string) => ({
  ...saved(role, text, seq, runId),
  timestamp: now + seq,
});

/** The gateway's side: what it saved of each session, and the files of the first one. */
function createServer() {
  const transcripts: Record<string, unknown[]> = {
    [SESSION_KEY]: [stored("user", "Earlier", 1), stored("assistant", "Earlier reply", 2)],
    [OTHER_KEY]: [stored("user", "Other question", 1), stored("assistant", "Other answer", 2)],
  };
  const rowOf = (key: unknown) => [main, other].find((row) => row.key === key);
  const file = { path: "notes.txt", workspacePath: "notes.txt", name: "notes.txt", missing: false };
  return {
    save: (key: string, ...messages: unknown[]) => transcripts[key]?.push(...messages),
    /** Starts the transcript of a new session. */
    open: (key: string, ...messages: unknown[]) => void (transcripts[key] = messages),
    handlers: {
      "chat.history": ({ sessionKey }: Record<string, unknown>) => ({
        messages: [...(transcripts[String(sessionKey)] ?? [])],
        sessionId: rowOf(sessionKey)?.sessionId,
        sessionInfo: rowOf(sessionKey),
      }),
      "sessions.resolve": () => ({
        ok: true,
        key: OTHER_KEY,
        agentId: "main",
        displayName: other.displayName,
      }),
      "sessions.files.list": ({ sessionKey }: Record<string, unknown>) => ({
        sessionKey,
        root: "/workspace",
        files: [{ ...file, kind: "modified" }],
        browser: { path: "", entries: [] },
      }),
      "sessions.files.get": ({ sessionKey }: Record<string, unknown>) => ({
        sessionKey,
        root: "/workspace",
        file: {
          ...file,
          kind: "modified",
          previewKind: "text",
          contentEncoding: "utf8",
          content: "Remember the milk",
        },
      }),
      "artifacts.list": () => ({ artifacts: [] }),
    },
  };
}

const FILE_METHODS = ["sessions.files.list", "sessions.files.get", "sessions.resolve"];
const HISTORY = ["chat.history", "chat.startup"];

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("indexedDB", new IDBFactory());
  return () => {
    resetThreadPresentation();
    resetChatThreadState();
  };
});

// The whole page is built, with the code of its panels.
describe("the chat page, from its address to a file", { timeout: 30_000 }, () => {
  it("opens, answers, shows a file, switches, reconnects and closes", async () => {
    const server = createServer();
    const page = await openChatPage("/chat/main", {
      rows: [main, other],
      methods: FILE_METHODS,
      agentModel: "openai/gpt-5",
      handlers: server.handlers,
    });

    // Open by link, with the stored transcript
    expect(page.route.status()).toEqual({ kind: "ready", retain: true });
    expect(page.foregroundChat.report?.data).toMatchObject({ sessionKey: SESSION_KEY });
    expect(page.panes()).toHaveLength(1);
    expect(page.texts()).toEqual(["Earlier", "Earlier reply"]);
    const firstPane = page.visiblePane();
    const first = page.pane();

    // Send
    first.chatProps().onDraftChange("What now?");
    await page.settle();
    void first.chatProps().onSend();
    await page.settle();
    const [sent] = page.calls("chat.send");
    expect(sent?.params).toMatchObject({ sessionKey: SESSION_KEY, message: "What now?" });
    expect(first.core.composer.draft()).toBe("");
    expect(page.texts()).toEqual(["Earlier", "Earlier reply", "What now?"]);

    // Stream
    const runId = String(sent?.params["idempotencyKey"]);
    page.chat(runId, "delta", { message: message("assistant", "Work") });
    await page.settle();
    page.chat(runId, "delta", { message: message("assistant", "Working on it") });
    await page.settle();
    expect(page.texts().at(-1)).toBe("Working on it");
    expect(first.chatProps().runActive).toBe(true);
    server.save(
      SESSION_KEY,
      stored("user", "What now?", 3, runId),
      stored("assistant", "Done.", 4, runId),
    );
    page.chat(runId, "final", { message: message("assistant", "Done.") });
    await page.settle();
    expect(page.texts().at(-1)).toBe("Done.");
    expect(first.chatProps().runActive).toBe(false);

    // A file in the side panel
    first.panels.callbacks().openSlot("workspace");
    await page.until(() => expect(page.panel("workspace")?.textContent).toContain("notes.txt"));
    const files = page.panel("workspace");
    const file = files?.querySelector<HTMLButtonElement>('button[aria-label="notes.txt"]');
    expect(file?.getAttribute("aria-description")).toBe("Changed");
    file?.click();
    await page.until(() => {
      expect(page.editors.map(({ text }) => text)).toEqual(["Remember the milk"]);
      expect(files?.contains(page.editors[0]?.element ?? null)).toBe(true);
    });

    // Another session by a link, through the page
    first.chatProps().onDraftChange("Not sent yet");
    page.route.open(OTHER_LINK);
    await page.settle();
    expect(page.route.page.location().pathname).toBe(OTHER_LINK);
    expect(page.texts()).toEqual(["Other question", "Other answer"]);
    expect(page.panel("workspace")).toBeNull();
    expect(page.pane().core.composer.draft()).toBe("");
    expect(page.panes()).toHaveLength(2);
    expect(first.core.presented()).toBe(false);

    // And back: the retained pane, as it was left
    page.route.open("/chat/main");
    await page.settle();
    expect(page.visiblePane()).toBe(firstPane);
    expect(page.pane()).toBe(first);
    expect(page.texts().at(-1)).toBe("Done.");
    expect(first.core.composer.draft()).toBe("Not sent yet");
    // The panel is open as before. The file was closed when the pane was hidden, as in ui/src.
    expect(page.panel("workspace")?.textContent).toContain("notes.txt");
    expect(page.editors.every(({ destroyed }) => destroyed)).toBe(true);

    // Reconnect: the transcript stays, and what was missed is read
    page.disconnect();
    await page.settle();
    expect(first.chatProps().connected).toBe(false);
    expect(page.texts().at(-1)).toBe("Done.");
    server.save(SESSION_KEY, stored("assistant", "While you were away", 5));
    page.request.mockClear();
    page.reconnect();
    await page.settle();
    expect(first.chatProps().connected).toBe(true);
    expect(page.texts().at(-1)).toBe("While you were away");
    expect(page.visiblePane()).toBe(firstPane);
    expect(page.texts()).toEqual([
      "Earlier",
      "Earlier reply",
      "What now?",
      "Done.",
      "While you were away",
    ]);

    // Close: nobody listens or asks any more
    page.close();
    await page.settle();
    expect(page.listeners()).toEqual(page.before);
    expect(page.foregroundChat.report).toBeUndefined();
    page.request.mockClear();
    page.emit("sessions.changed", { sessionKey: SESSION_KEY, session: main });
    page.disconnect();
    page.reconnect();
    await page.settle();
    expect(page.calls(...HISTORY, "chat.send", "sessions.files.list")).toEqual([]);
  });

  it("opens a short link that the gateway has to resolve", async () => {
    const server = createServer();
    const page = await openChatPage(OTHER_LINK, {
      rows: [],
      methods: FILE_METHODS,
      handlers: server.handlers,
    });
    expect(page.calls("sessions.resolve")).toHaveLength(1);
    expect(page.pane().core.host.sessionKey).toBe(OTHER_KEY);
    expect(page.texts()).toEqual(["Other question", "Other answer"]);
  });

  it("keeps a late transcript with the session that asked for it", async () => {
    const server = createServer();
    const late = Promise.withResolvers<void>();
    let held = true;
    const history = server.handlers["chat.history"];
    const read = async (params: Record<string, unknown>) => {
      if (held && params["sessionKey"] === SESSION_KEY) {
        await late.promise;
      }
      return history(params);
    };
    const page = await openChatPage("/chat/main", {
      rows: [main, other],
      methods: FILE_METHODS,
      handlers: { ...server.handlers, "chat.history": read, "chat.startup": read },
    });
    const first = page.pane();
    expect(page.texts()).toEqual([]);

    page.route.open(OTHER_LINK);
    await page.settle();
    expect(page.texts()).toEqual(["Other question", "Other answer"]);
    held = false;
    late.resolve();
    await page.settle();
    expect(page.pane().core.host.sessionKey).toBe(OTHER_KEY);
    expect(page.texts()).toEqual(["Other question", "Other answer"]);

    page.route.open("/chat/main");
    await page.settle();
    expect(page.pane()).toBe(first);
    expect(page.texts()).toEqual(["Earlier", "Earlier reply"]);
  });

  it("leaves nothing behind when it closes while the transcript loads", async () => {
    const server = createServer();
    const late = Promise.withResolvers<void>();
    const history = server.handlers["chat.history"];
    const read = async (params: Record<string, unknown>) => {
      await late.promise;
      return history(params);
    };
    const page = await openChatPage("/chat/main", {
      rows: [main, other],
      handlers: { ...server.handlers, "chat.history": read, "chat.startup": read },
    });
    const { host } = page.pane().core;
    page.close();
    late.resolve();
    page.request.mockClear();
    await page.settle();
    expect(host.chatMessages).toEqual([]);
    expect(page.listeners()).toEqual(page.before);
    expect(page.request.mock.calls).toEqual([]);
  });

  it("sends what was written offline once, in the session it was written for", async () => {
    const server = createServer();
    const page = await openChatPage("/chat/main", {
      rows: [main, other],
      methods: FILE_METHODS,
      agentModel: "openai/gpt-5",
      handlers: server.handlers,
    });
    const first = page.pane();
    page.disconnect();
    await page.settle();
    first.chatProps().onDraftChange("Written offline");
    void first.chatProps().onSend();
    await page.settle();
    expect(page.calls("chat.send")).toEqual([]);
    page.route.open(OTHER_LINK);
    await page.settle();

    page.reconnect();
    await page.settle();
    expect(page.pane().core.host.sessionKey).toBe(OTHER_KEY);
    expect(
      page.calls("chat.send").map(({ params }) => [params["sessionKey"], params["message"]]),
    ).toEqual([[SESSION_KEY, "Written offline"]]);
    expect(page.texts()).not.toContain("Written offline");
  });

  // From ui/src/pages/chat/chat-page-pending-retention.test.ts, which mounts the Solid page.
  it.each(["admitted", "withdrawn"] as const)(
    "keeps the previous pane while a new agent is created, and after that was %s",
    async (outcome) => {
      const created = sessionRow({
        key: "agent:new-agent:main",
        agentId: "new-agent",
        sessionId: "session-new",
        status: "done",
      });
      const server = createServer();
      const page = await openChatPage("/chat/main", {
        rows: [main],
        methods: FILE_METHODS,
        handlers: {
          ...server.handlers,
          "sessions.resolve": () => ({ ok: true, key: created.key, agentId: "new-agent" }),
        },
      });
      const firstPane = page.visiblePane();
      const first = page.pane();
      const opened = () =>
        page.calls("chat.startup", "chat.history").map(({ params }) => params["sessionKey"]);
      const before = opened();
      expect(before).toContain(SESSION_KEY);

      const { chatSubmissions } = page.context;
      const creation = { sessionKey: created.key, admitted: false };
      const clear = chatSubmissions.beginCreate({
        creation,
        displayName: "New agent",
        message: null,
        canDisplay: () => true,
      });
      page.route.open("/chat/new-agent");
      await page.settle();
      expect(page.panes()).toEqual([firstPane]);
      expect(firstPane.getAttribute("aria-hidden")).toBe("true");
      expect(firstPane.hasAttribute("inert")).toBe(true);
      expect(first.core.presented()).toBe(false);
      expect(opened()).toEqual(before);

      if (outcome === "admitted") {
        page.setRows([main, created]);
        server.open(created.key, stored("assistant", "Hi, I am the new agent", 1));
        creation.admitted = true;
      } else {
        page.route.open("/chat/main");
      }
      clear();
      await page.settle();
      if (outcome === "admitted") {
        expect(page.texts()).toEqual(["Hi, I am the new agent"]);
        expect(page.panes()).toHaveLength(2);
        expect(page.pane().core.host.sessionKey).toBe(created.key);
        expect(firstPane.getAttribute("aria-hidden")).toBe("true");
        expect(opened().slice(before.length)).toEqual([created.key]);
      } else {
        expect(page.panes()).toEqual([firstPane]);
        expect(page.pane()).toBe(first);
        expect(firstPane.getAttribute("aria-hidden")).toBe("false");
        expect(page.texts()).toEqual(["Earlier", "Earlier reply"]);
        expect(opened()).toEqual(before);
      }
    },
  );
});
