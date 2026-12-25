import { loadSettings } from "@ui/app/settings.ts";
import { CHAT_TRANSCRIPT_LOADING_CHANGED_EVENT } from "@ui/pages/chat/chat-history-events.ts";
import { createActiveSessionPlacement } from "@ui/test-helpers/session-placement.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { memoryStorage } from "../send-engine/testing/chat-send-host";
import {
  createChatPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  sessionRow,
  settle,
} from "./testing/pane-core-fixture";

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
});

type Init = NonNullable<Parameters<typeof createChatPaneApplication>[0]>;
type Inputs = Parameters<ReturnType<typeof createChatPaneApplication>["openChatPane"]>[0];

function openPane(init: Init = {}, inputs: Inputs = {}) {
  const application = createChatPaneApplication({ agentModel: "openai/gpt-5", ...init });
  return { ...application, ...application.openChatPane(inputs) };
}

const message = (content: string, id: string) => ({
  role: "assistant",
  content,
  timestamp: 1,
  __openclaw: { id, seq: 1 },
});

describe("a transcript that the page read ahead", () => {
  const prefetched = {
    kind: "snapshot",
    snapshot: { messages: [message("Read ahead", "m1")], sessionId: SESSION_ID },
  } as never;

  function openReading() {
    const history = Promise.withResolvers<unknown>();
    const page = openPane({ handlers: { "chat.history": () => history.promise } });
    const answer = async (...messages: unknown[]) => {
      history.resolve({
        messages,
        sessionId: SESSION_ID,
        sessionInfo: sessionRow({ status: "done" }),
      });
      await settle();
    };
    const shown = () =>
      page.host.chatMessages.map((entry) => (entry as { content: string }).content);
    return { ...page, answer, shown };
  }

  it("is shown until the read of the pane answers", async () => {
    const page = openReading();
    await settle();
    expect(page.element.transcriptLoading).toBe(true);
    page.element.adoptPrefetchedHistory(prefetched);
    expect(page.shown()).toEqual(["Read ahead"]);
    await page.answer(message("Current", "m2"));
    expect(page.shown()).toEqual(["Current"]);
    expect(page.element.transcriptLoading).toBe(false);
    expect(page.events()).toContain(CHAT_TRANSCRIPT_LOADING_CHANGED_EVENT);
  });

  it("is ignored when it was read for another state, or comes too late", async () => {
    const page = openReading();
    await settle();
    page.element.adoptPrefetchedHistory(prefetched, "another-cursor");
    expect(page.shown()).toEqual([]);
    await page.answer(message("Current", "m2"));
    page.element.adoptPrefetchedHistory(prefetched);
    expect(page.shown()).toEqual(["Current"]);
  });
});

describe("what the page asks of a pane", () => {
  it("saves the draft before the pane is dropped", async () => {
    const page = openPane();
    await settle();
    page.host.handleChatDraftChange("Half written", []);
    page.element.prepareForEviction();
    const next = page.openChatPane({ paneId: "next", presentationId: "next" });
    await settle();
    expect(next.host.chatMessage).toBe("Half written");
  });

  it("attaches a comment on selected text, but not for somebody who may only read", async () => {
    const annotation = {
      text: "selected",
      comment: "Explain this",
      sessionKey: "agent:main:source",
      start: 0,
      end: 8,
    };
    const page = openPane();
    await settle();
    expect(page.element.stageSelectionComment(annotation)).toBe(true);
    expect(page.host.chatAttachments).toHaveLength(1);

    page.setRows([sessionRow({ status: "done", visibility: "suggest", sharingRole: "viewer" })]);
    await page.sessions.refresh({ force: true });
    await settle();
    expect(page.element.stageSelectionComment(annotation)).toBe(false);
    expect(page.host.chatAttachments).toHaveLength(1);
  });

  it("starts Talk only in the pane that is on screen", async () => {
    const page = openPane();
    await settle();
    const toggle = vi.fn(async () => undefined);
    page.host.toggleRealtimeTalk = toggle;
    const playback = {} as never;
    page.element.visuallyPresented = false;
    page.element.startRealtimeTalk(playback);
    page.element.visuallyPresented = true;
    page.element.active = false;
    page.element.startRealtimeTalk(playback);
    expect(toggle).not.toHaveBeenCalled();
    page.element.active = true;
    page.element.startRealtimeTalk(playback);
    expect(toggle).toHaveBeenCalledExactlyOnceWith(playback);
  });

  it("opens the session of a queued message that is being edited", async () => {
    const page = openPane();
    await settle();
    page.disconnect();
    page.host.handleChatDraftChange("Send later", []);
    await page.pane.chatProps().onSend?.();
    page.host.editQueuedChatMessage(page.host.chatQueue[0]!.id);
    expect(page.element.hasQueuedMessageEdit).toBe(true);
    page.host.reviewQueuedMessageEdit?.();
    await settle();
    expect(page.inputs.onFocusPane()).toHaveBeenCalledWith("single", "review-edit");
    expect(page.context.navigate).toHaveBeenCalledWith("chat", expect.anything());
  });
});

describe("what other parts put into the composer", () => {
  it("attaches the page that the assistant was opened from, once per link", async () => {
    const workContextAttachment = { page: "Usage", title: "Costs", focusComposer: true };
    const page = openPane({}, { workContextAttachment });
    const textarea = document.createElement("textarea");
    page.element.append(textarea);
    onTestFinished(page.pane.state.composer.element.attach(textarea));
    await vi.waitFor(() => expect(page.host.chatAttachments).toHaveLength(1));
    expect(page.host.chatAttachments[0]).toMatchObject({ workContext: { page: "Usage" } });
    expect(document.activeElement).toBe(textarea);

    page.pane.state.composer.setAttachments([]);
    page.element.presented = false;
    page.element.presented = true;
    await settle();
    expect(page.host.chatAttachments).toEqual([]);

    page.inputs.workContextAttachment.set({ page: "Agents" });
    await vi.waitFor(() =>
      expect(page.host.chatAttachments).toMatchObject([{ workContext: { page: "Agents" } }]),
    );
  });

  it("takes a draft of the native application in the active pane only", async () => {
    const listeners = new Set<(draft: string) => void>();
    const nativeChatDrafts = {
      subscribe: (listener: (draft: string) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const page = openPane({ context: { nativeChatDrafts } } as Init);
    await settle();
    for (const listener of listeners) {
      listener("From the menu bar");
    }
    expect(page.host.chatMessage).toBe("From the menu bar");
    page.element.active = false;
    await settle();
    expect(listeners.size).toBe(0);
  });

  it("takes a new draft of the address, and keeps the one that is typed", async () => {
    const page = openPane();
    await settle();
    page.host.handleChatDraftChange("Typed", []);
    page.inputs.compact.set(true);
    await settle();
    expect(page.host.chatMessage).toBe("Typed");
    page.inputs.draft.set("From the link");
    await settle();
    expect(page.host.chatMessage).toBe("From the link");
  });
});

describe("the desktop that a session works on", () => {
  const row = () =>
    sessionRow({
      status: "running",
      placement: createActiveSessionPlacement({ environmentId: "worker-1" }),
    });
  const status = {
    id: "worker-1",
    type: "worker",
    status: "available",
    desktop: true,
    worker: {
      providerId: "test",
      state: "attached",
      ageMs: 1,
      attachedSessionIds: [SESSION_ID],
      tunnelStatus: "connected",
    },
  };

  it("opens beside the conversation once the gateway confirms it, and is not stored", async () => {
    const page = openPane({
      rows: [row()],
      methods: ["desktop.observe", "environments.status"],
      handlers: { "environments.status": () => status },
    });
    const slots = () =>
      page.host.sidebarLayout.columns.flatMap(({ panels }) => panels.map(({ slot }) => slot));
    await vi.waitFor(() => expect(slots()).toContain("desktop"));
    expect(page.core.desktopTarget()).toBe("worker-1");
    expect(JSON.stringify(loadSettings().sidebarSessionLayouts ?? {})).not.toContain("desktop");
  });

  it("stays closed when the gateway cannot show it", async () => {
    const page = openPane({
      rows: [row()],
      handlers: { "environments.status": () => status },
    });
    await settle();
    expect(page.calls("environments.status")).toEqual([]);
    expect(JSON.stringify(page.host.sidebarLayout)).not.toContain("desktop");
  });
});

describe("what the page reads from a pane", () => {
  it("names its session and what runs in it, while there is a connection", async () => {
    const page = openPane();
    await settle();
    expect(page.element.sessionKey).toBe(SESSION_KEY);
    expect(page.element.paneId).toBe("single");
    expect(page.element.runActivity).toMatchObject({ agentId: "main", working: false });
    page.disconnect();
    await settle();
    expect(page.element.runActivity).toBeNull();
  });
});
