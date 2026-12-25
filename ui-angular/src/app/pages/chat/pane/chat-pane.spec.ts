import { chatPanesWithin } from "@ui/pages/chat/chat-pane-elements.ts";
import { PRESENTATION_CHANGED_EVENT } from "@ui/lib/presentation.ts";
import { SIDEBAR_GEOMETRY_COMMIT_EVENT } from "@ui/pages/chat/sidebar-layout.ts";
import { CHAT_ROUTE_READY_EVENT } from "@ui/pages/chat/chat-history-events.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createChatPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  settle,
} from "./testing/pane-core-fixture";

const said = (text: string, id: string) => ({
  role: "assistant",
  content: [{ type: "text", text }],
  timestamp: 1,
  __openclaw: { id },
});

describe("createChatPane", () => {
  it("shows the transcript, and says on its element that it is ready", async () => {
    const application = createChatPaneApplication({
      handlers: {
        "chat.history": () => ({ messages: [said("Hello", "m1")], sessionId: SESSION_ID }),
      },
    });
    const { pane, element, events } = application.openChatPane();
    expect(element.transcriptReady).toBe(false);
    expect(pane.chatProps().loading).toBe(true);

    await settle();

    expect(element.transcriptReady).toBe(true);
    expect(pane.chatProps()).toMatchObject({
      sessionKey: SESSION_KEY,
      loading: false,
      connected: true,
      messages: [expect.objectContaining({ role: "assistant" })],
    });

    expect(events()).not.toContain(CHAT_ROUTE_READY_EVENT);
    pane.core.composer.element.attach(document.createElement("textarea"));
    await settle();
    expect(events().filter((type) => type === CHAT_ROUTE_READY_EVENT)).toHaveLength(1);
  });

  it("lets the transcript follow a side panel that has changed its size", async () => {
    const { pane, element } = createChatPaneApplication().openChatPane();
    const listened: string[] = [];
    const listen = element.addEventListener.bind(element);
    element.addEventListener = (...parameters: Parameters<HTMLElement["addEventListener"]>) => {
      listened.push(parameters[0]);
      listen(...parameters);
    };

    pane.transcript.renderSession(SESSION_KEY, () => undefined);
    await settle();

    expect(listened).toContain(SIDEBAR_GEOMETRY_COMMIT_EVENT);
  });

  it("registers on the page until it is destroyed, and then lets go of the application", async () => {
    const application = createChatPaneApplication();
    // The gateway service of the page starts with its first pane, and stays.
    application.openChatPane().close();
    await settle();
    const before = application.listeners();
    const { element, close } = application.openChatPane();
    await settle();
    expect(chatPanesWithin(document)).toContain(element);

    close();

    expect(chatPanesWithin(document)).not.toContain(element);
    // The outbox shared by the panes lets go in a microtask after the last one.
    await settle();
    expect(application.listeners()).toEqual(before);
  });

  it("reports a change of the presentation to the page at once", async () => {
    const application = createChatPaneApplication();
    const { pane, element, events } = application.openChatPane({ active: false });
    await settle();
    expect(element.active).toBe(false);

    element.active = true;
    element.presented = false;

    expect(pane.selected()).toBe(true);
    expect(pane.core.presented()).toBe(false);
    expect(element.conversationPresented).toBe(false);
    expect(events()).toContain(PRESENTATION_CHANGED_EVENT);
  });

  it("keeps its conversation and says so when the route names another one", async () => {
    const other = sessionRow({ key: "agent:main:other", sessionId: "other", status: "done" });
    const application = createChatPaneApplication({
      rows: [sessionRow({ status: "done" }), other],
    });
    const { pane, inputs, host } = application.openChatPane();
    await settle();

    inputs.sessionKey.set(other.key);
    await settle();

    expect(pane.outdated()).toBe(true);
    expect(host.sessionKey).toBe(SESSION_KEY);
  });

  it("stops the view model while nobody sees it", async () => {
    const application = createChatPaneApplication();
    const { pane, element, host } = application.openChatPane();
    await settle();
    const shown = pane.chatProps();
    element.presented = false;

    host.chatError = "later";
    expect(pane.chatProps()).toBe(shown);

    element.presented = true;
    expect(pane.chatProps()).not.toBe(shown);
  });

  it("calls the page with its own id", async () => {
    const onPaneSessionChange = vi.fn(() => true);
    const application = createChatPaneApplication();
    const { pane, inputs } = application.openChatPane({ paneId: "left" });
    inputs.onPaneSessionChange.set(onPaneSessionChange);
    await settle();

    pane.chatProps().onSessionSelect("agent:main:next");

    expect(onPaneSessionChange).toHaveBeenCalledWith("left", "agent:main:next");
  });

  it("ends an open draft when another account signs in on the same connection", async () => {
    const user = (id: string) => ({ id, name: id, identity: { type: "profile" as const, id } });
    const application = createChatPaneApplication({
      methods: ["sessions.groups.create"],
      snapshot: { selfUser: user("ada") },
    });
    const { core } = application.openChatPane();
    await settle();
    const draft = core.draftSignal();
    application.publish({ selfUser: user("ada") });
    await settle();
    expect(draft.aborted).toBe(false);

    application.publish({ selfUser: user("bob") });
    await settle();

    expect(draft.aborted).toBe(true);
    expect(core.draftSignal().aborted).toBe(false);
  });

  it("asks nothing in a side chat about text that an earlier connection showed", async () => {
    const application = createChatPaneApplication();
    const { pane } = application.openChatPane();
    await settle();
    const open = vi.spyOn(pane.panels, "openSessionCompanion").mockResolvedValue(true);
    const annotation = {
      sessionKey: SESSION_KEY,
      text: "Hello",
      comment: "Why?",
      start: 0,
      end: 5,
    };
    const earlier = pane.chatProps().onSideChatSelection;

    application.disconnect();
    application.reconnect();
    await settle();

    expect(earlier(annotation)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    await expect(pane.chatProps().onSideChatSelection(annotation)).resolves.toBe(true);
  });

  // From ui/src/pages/chat/chat-message-access.test.ts, which renders the Solid pane.
  it.each([
    { sessionKey: SESSION_KEY, routing: {} },
    { sessionKey: "global", routing: { agentId: "main" } },
  ])("loads a full message of $sessionKey with only the agent it needs", async (example) => {
    const { sessionKey, routing } = example;
    const read = vi.fn(() => ({ ok: true, message: { role: "assistant" } }));
    const application = createChatPaneApplication({
      methods: ["chat.message.get"],
      handlers: { "chat.message.get": read },
    });
    const { pane } = application.openChatPane({ sessionKey });
    await settle();
    const { fullMessageAgentId, loadFullAssistantMessage } = pane.chatProps();
    await loadFullAssistantMessage?.({
      sessionKey,
      ...(fullMessageAgentId ? { agentId: fullMessageAgentId } : {}),
      messageId: "message-1",
    });
    expect(read).toHaveBeenCalledExactlyOnceWith({
      sessionKey,
      ...routing,
      messageId: "message-1",
      maxChars: 500_000,
    });
  });

  it("does not offer full messages of a catalog session", async () => {
    const application = createChatPaneApplication({
      methods: ["chat.message.get"],
      handlers: {
        "sessions.catalog.list": () => ({ catalogs: [] }),
        "sessions.catalog.read": () => ({ items: [] }),
      },
    });
    const { pane } = application.openChatPane({
      sessionKey: "catalog:catalog-1:host-1:thread-1",
    });
    await settle();
    expect(pane.chatProps().loadFullAssistantMessage).toBeNull();
  });
});
