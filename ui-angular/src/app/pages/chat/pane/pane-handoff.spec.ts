import type { ChatPaneInputs } from "../../../chat/contracts/chat-pane";
import { adoptBootComposer, retireBootComposer } from "@ui/app/boot-composer.ts";
import { preparePaneSessionHandoff } from "@ui/pages/chat/chat-pane-shared.ts";
import type { PaneSessionHandoff } from "@ui/pages/chat/chat-pane-handoff-lifecycle.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  createChatPaneApplication,
  SESSION_ID,
  SESSION_KEY,
  settle,
} from "./testing/pane-core-fixture";

const DRAFT = "Continue from the catalog";

/** The textarea of a composer view. */
function mountComposer(page: ReturnType<typeof openPane>) {
  const textarea = document.createElement("textarea");
  textarea.value = page.host.chatMessage;
  page.element.append(textarea);
  onTestFinished(page.pane.state.composer.element.attach(textarea));
  return textarea;
}

function openPane(
  handoff: Partial<PaneSessionHandoff> | null,
  inputs: Partial<ChatPaneInputs> = {},
  handlers: Record<string, (params: Record<string, unknown>) => unknown> = {},
) {
  const application = createChatPaneApplication({ handlers });
  if (handoff) {
    preparePaneSessionHandoff(application.context, "single", SESSION_KEY, {
      attachments: [],
      draft: DRAFT,
      ...handoff,
    });
  }
  return { ...application, ...application.openChatPane(inputs) };
}

describe("what another pane left for the session", () => {
  it("is in the composer from the start, and is taken once", async () => {
    const page = openPane({ replyTarget: { kind: "id", id: "m1" } as never, focus: true });
    expect(page.host.chatMessage).toBe(DRAFT);
    expect(page.host.chatReplyTarget).toMatchObject({ id: "m1" });

    const textarea = mountComposer(page);
    await settle();
    expect(document.activeElement).toBe(textarea);
    expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([DRAFT.length, DRAFT.length]);
    page.close();

    const again = page.openChatPane({ paneId: "single" });
    again.host.handleChatDraftChange("", []);
    await settle();
    expect(page.calls("chat.send")).toEqual([]);
  });

  it("leaves the focus alone when the draft changed", async () => {
    const page = openPane({ focus: true });
    const textarea = mountComposer(page);
    page.host.handleChatDraftChange("Something else", []);
    await settle();
    expect(document.activeElement).not.toBe(textarea);
  });

  it("starts the dictation of the composer", async () => {
    const page = openPane({ dictate: true });
    const start = vi.fn();
    page.pane.handoff.registerDictation(start);
    await settle();
    expect(start).toHaveBeenCalledOnce();
  });

  it("starts no dictation that was taken back", async () => {
    const page = openPane({ dictate: true });
    const start = vi.fn();
    page.pane.handoff.registerDictation(start)();
    await settle();
    expect(start).not.toHaveBeenCalled();
  });
});

describe("a message that another pane sends in the session", () => {
  function openSending() {
    const history = Promise.withResolvers<unknown>();
    const page = openPane({ send: true }, {}, { "chat.history": () => history.promise });
    const transcript = {
      messages: [{ role: "assistant", content: "Adopted transcript" }],
      sessionId: SESSION_ID,
      sessionInfo: { key: SESSION_KEY, sessionId: SESSION_ID, kind: "direct", updatedAt: 1 },
    };
    return { ...page, answer: () => history.resolve(transcript), fail: history.reject };
  }

  it("goes out once the transcript is there, and only once", async () => {
    const page = openSending();
    await settle();
    expect(page.calls("chat.send")).toEqual([]);
    expect(page.host.chatMessage).toBe(DRAFT);

    page.answer();
    await vi.waitFor(() => expect(page.calls("chat.send")).toHaveLength(1));
    expect(page.calls("chat.send")[0]?.params.message).toBe(DRAFT);
    page.element.presented = false;
    page.element.presented = true;
    await settle();
    expect(page.calls("chat.send")).toHaveLength(1);
  });

  it.each([
    ["the reader edits it", (page) => page.host.handleChatDraftChange("My own words", [])],
    [
      "the pane is hidden",
      (page) => {
        page.element.presented = false;
        page.element.presented = true;
      },
    ],
    [
      "the connection is lost",
      (page) => {
        page.disconnect();
        page.reconnect();
      },
    ],
  ] satisfies [string, (page: ReturnType<typeof openSending>) => void][])(
    "stays in the composer when %s first",
    async (_name, change) => {
      const page = openSending();
      await settle();
      change(page);
      const draft = page.host.chatMessage;
      page.answer();
      await settle();
      expect(page.calls("chat.send")).toEqual([]);
      expect(page.host.chatMessage).toBe(draft);
    },
  );

  it("stays in the composer when the transcript cannot be read", async () => {
    const page = openSending();
    await settle();
    page.fail(new Error("Transcript unavailable"));
    await settle();
    expect(page.calls("chat.send")).toEqual([]);
    expect(page.host.chatMessage).toBe(DRAFT);
  });
});

describe("what was typed before the application was loaded", () => {
  function typeAhead(text: string, state: { focused?: boolean; submit?: boolean } = {}) {
    const boot = document.createElement("textarea");
    boot.id = "openclaw-boot-composer";
    boot.value = text;
    boot.toggleAttribute("data-focused", state.focused === true);
    boot.toggleAttribute("data-submit-queued", state.submit === true);
    document.body.append(boot);
    boot.setSelectionRange(1, 3);
    document.documentElement.toggleAttribute("data-openclaw-boot-chat", true);
    adoptBootComposer(true);
    onTestFinished(() => {
      retireBootComposer();
      document.documentElement.removeAttribute("data-openclaw-boot-chat");
    });
    return boot;
  }

  it("goes on in the composer with its focus, selection and submit", async () => {
    const boot = typeAhead("Early words", { focused: true, submit: true });
    const page = openPane(null, { ownsRouteComposer: true });
    await settle();
    expect(boot.isConnected).toBe(false);
    expect(page.host.chatMessage).toBe("Early words");
    expect(page.pane.handoff.queuedSubmit()).toBe("Early words");

    const textarea = mountComposer(page);
    await settle();
    expect(document.activeElement).toBe(textarea);
    await vi.waitFor(() =>
      expect([textarea.selectionStart, textarea.selectionEnd]).toEqual([1, 3]),
    );
    page.pane.handoff.clearQueuedSubmit();
    expect(page.pane.handoff.queuedSubmit()).toBeNull();
  });

  it("follows a saved draft, and is not submitted with it", async () => {
    typeAhead("Early words", { submit: true });
    const page = openPane({ draft: "Saved" }, { ownsRouteComposer: true });
    await settle();
    expect(page.host.chatMessage).toBe("Saved\nEarly words");
    expect(page.pane.handoff.queuedSubmit()).toBeNull();
  });

  it("is left to the pane that owns the composer of the route", async () => {
    const boot = typeAhead("Early words");
    const page = openPane(null);
    await settle();
    expect(boot.isConnected).toBe(true);
    expect(page.host.chatMessage).toBe("");
  });
});
