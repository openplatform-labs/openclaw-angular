import { runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  createPageInjector,
  mockDocumentVisibility,
} from "../../../core/adapters/testing/gateway-fixture";
import { loadChatComposerState } from "@ui/pages/chat/composer-draft-storage.ts";
import { recordNonTranscriptInputHistory } from "@ui/pages/chat/input-history.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createChatComposerState } from "./chat-composer-state";
import { createComposerHost, nativeHistoryMessage } from "./testing/chat-pane";
import { createComposerPage, stubStorage } from "./testing/composer-page";

const mention = { profileId: "sam", start: 4, end: 8 };
const clipped = {
  role: "user",
  content: "Excerpt",
  timestamp: 1,
  __openclaw: { id: "long-prompt", truncated: true },
};

let storage: Storage;
beforeEach(() => {
  storage = stubStorage();
  return () => vi.restoreAllMocks();
});

const savedDraft = (state: Parameters<typeof loadChatComposerState>[0], key: string) =>
  loadChatComposerState(state, key).snapshot?.draft ?? "";

describe("draft", () => {
  it("shows changes made by the user and by the page state", () => {
    const { composer, state, textarea, type } = createComposerPage();
    type("Hello");
    expect([composer.draft(), state.chatMessage]).toEqual(["Hello", "Hello"]);
    state.handleChatDraftChange("From elsewhere");
    TestBed.tick();
    expect([composer.draft(), textarea.value]).toEqual(["From elsewhere", "From elsewhere"]);
    state.chatMessage = "";
    state.composerDraftChanged?.();
    TestBed.tick();
    expect([composer.draft(), textarea.value]).toEqual(["", ""]);
  });

  it("keeps mentions that an edit left intact and drops the others", () => {
    const { composer, type } = createComposerPage();
    composer.setDraft("Ask @Sam", [mention]);
    type("Ask @Sam tomorrow");
    expect(composer.mentions()).toEqual([mention]);
    type("Ask Sam tomorrow");
    expect(composer.mentions()).toEqual([]);
  });

  it("does not replace text while an input method is composing", () => {
    const { composer, state, textarea } = createComposerPage();
    textarea.dispatchEvent(new CompositionEvent("compositionstart"));
    textarea.value = "ㅎ";
    state.handleChatDraftChange("Restored");
    TestBed.tick();
    expect(textarea.value).toBe("ㅎ");
    textarea.value = "한";
    textarea.dispatchEvent(new CompositionEvent("compositionend"));
    composer.setDraft(textarea.value);
    TestBed.tick();
    expect([composer.draft(), textarea.value]).toEqual(["한", "한"]);
  });

  it("shows presented text without changing the draft", () => {
    const { composer, textarea } = createComposerPage();
    composer.setDraft("Draft");
    const release = composer.presentText(() => `${composer.draft()} and more`);
    TestBed.tick();
    expect([composer.draft(), textarea.value]).toEqual(["Draft", "Draft and more"]);
    release();
    TestBed.tick();
    expect(textarea.value).toBe("Draft");
  });

  it("publishes reply target, goal mode and attachments", () => {
    const { composer, state } = createComposerPage();
    const target = { messageId: "m1", text: "Quoted", senderLabel: null };
    composer.setReply(target);
    composer.setGoalMode({ action: "start" });
    composer.setAttachments([{ id: "a", mimeType: "text/plain", fileName: "a.txt" }]);
    expect(composer.replyTarget()).toBe(target);
    expect(composer.goalMode()).toEqual({ action: "start" });
    expect(composer.attachments().map(({ id }) => id)).toEqual(["a"]);
    expect(state.chatReplyTarget).toBe(target);
    composer.setReply(null);
    expect(composer.replyTarget()).toBeNull();
  });
});

describe("storage", () => {
  it("restores the stored draft, then adopts, then reports that it is restored", async () => {
    const first = createComposerPage();
    first.composer.start();
    first.composer.setDraft("Ask @Sam", [mention]);
    first.composer.persistNow();
    first.leave();

    const { host: state } = createComposerHost({ fields: { client: first.client } });
    const composer = runInInjectionContext(createPageInjector(), () =>
      createChatComposerState(state),
    );
    const seen: string[] = [];
    expect(composer.restored()).toBe(false);
    composer.start(() => seen.push(state.chatMessage));
    expect(seen).toEqual(["Ask @Sam"]);
    expect(composer.mentions()).toEqual([mention]);
    expect(composer.restored()).toBe(false);
    await vi.waitFor(() => expect(composer.restored()).toBe(true));
  });

  it("does not replace text typed before the start", () => {
    const { composer, state } = createComposerPage();
    composer.setDraft("Typed early");
    composer.start();
    expect(state.chatMessage).toBe("Typed early");
  });

  it("saves on a route switch and keeps the draft in memory when the storage is full", () => {
    const { composer, state } = createComposerPage();
    composer.start();
    composer.setDraft("Keep me");
    expect(composer.flushForRouteSwitch().status).toBe("persisted");
    expect(savedDraft(state, state.sessionKey)).toBe("Keep me");
    expect(state.chatComposerFallbackByScope).toEqual({});

    vi.spyOn(storage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    composer.setDraft("Too much");
    expect(composer.flushForRouteSwitch().status).toBe("storage-failed");
    expect(Object.values(state.chatComposerFallbackByScope)).toMatchObject([
      { message: "Too much" },
    ]);
  });

  it("takes text from the textarea and saves it when the page is hidden", () => {
    const show = mockDocumentVisibility();
    const { composer, state, textarea } = createComposerPage();
    composer.start();
    textarea.value = "Not yet committed";
    show("hidden");
    expect(composer.draft()).toBe("Not yet committed");
    composer.persistNow();
    expect(savedDraft(state, state.sessionKey)).toBe("Not yet committed");
  });

  it("saves when its page is destroyed and then leaves the page state alone", () => {
    const { composer, leave, state } = createComposerPage();
    composer.start();
    expect(state.canRestoreComposer?.()).toBe(true);
    composer.setDraft("Leaving");
    leave();
    expect(savedDraft(state, state.sessionKey)).toBe("Leaving");
    expect(state.canRestoreComposer?.()).toBe(false);
  });

  it("stops saving while another pane has the draft", () => {
    const { composer, state } = createComposerPage();
    composer.start();
    composer.setDraft("First");
    composer.pause();
    expect(savedDraft(state, state.sessionKey)).toBe("First");
    expect(state.canRestoreComposer?.()).toBe(false);
    state.chatMessage = "";
    composer.resume(true);
    expect(composer.draft()).toBe("First");
    expect(state.canRestoreComposer?.()).toBe(true);
  });
});

describe("history keys", () => {
  it("recalls older prompts and returns to the draft with its mentions", async () => {
    const page = createComposerPage();
    const { composer, press, state, textarea } = page;
    state.chatMessages = [nativeHistoryMessage(1), nativeHistoryMessage(3)];
    composer.setDraft("Ask @Sam", [mention]);
    TestBed.tick();
    textarea.setSelectionRange(0, 0);
    expect(press("ArrowUp")).toEqual({ used: true, prevented: true });
    expect([composer.draft(), textarea.value]).toEqual(["message 3", "message 3"]);
    await vi.waitFor(() => expect(textarea.selectionStart).toBe(0));
    expect(press("ArrowUp").used).toBe(true);
    expect(textarea.value).toBe("message 1");
    textarea.setSelectionRange(9, 9);
    press("ArrowDown");
    textarea.setSelectionRange(9, 9);
    expect(press("ArrowDown").used).toBe(true);
    expect(textarea.value).toBe("Ask @Sam");
    expect(composer.mentions()).toEqual([mention]);
    await vi.waitFor(() => expect(textarea.selectionStart).toBe(8));
  });

  it.each(["modifier", "inside the text", "goal text", "read-only", "composing"])(
    "leaves the key to the browser: %s",
    (reason) => {
      const { composer, press, state, textarea } = createComposerPage();
      state.chatMessages = [nativeHistoryMessage(1)];
      composer.setDraft("Draft");
      TestBed.tick();
      textarea.setSelectionRange(0, 0);
      if (reason === "inside the text") {
        textarea.setSelectionRange(2, 2);
      } else if (reason === "goal text") {
        composer.setGoalMode({ action: "start" });
      } else if (reason === "read-only") {
        textarea.readOnly = true;
      } else if (reason === "composing") {
        textarea.dispatchEvent(new CompositionEvent("compositionstart"));
      }
      expect(press("ArrowUp", { shiftKey: reason === "modifier" })).toEqual({
        used: false,
        prevented: false,
      });
      expect(composer.draft()).toBe("Draft");
    },
  );

  function delayedRecall() {
    const full = Promise.withResolvers<unknown>();
    const page = createComposerPage({ respond: () => full.promise });
    page.state.currentSessionId = "session-id";
    page.state.chatMessages = [clipped];
    page.type("Unsent request");
    page.textarea.setSelectionRange(0, 0);
    expect(page.press("ArrowUp")).toEqual({ used: true, prevented: true });
    expect(page.composer.recalling()).toBe(true);
    const arrive = async () => {
      const { pending } = page.state.chatInputRecall ?? {};
      full.resolve({ ok: true, message: { role: "user", content: "The full prompt" } });
      await pending?.result;
      await Promise.resolve();
      TestBed.tick();
    };
    return { ...page, arrive };
  }

  it("reports a prompt being fetched until it is shown", async () => {
    const { arrive, composer, request, textarea } = delayedRecall();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    await arrive();
    await vi.waitFor(() => expect(textarea.value).toBe("The full prompt"));
    expect(composer.recalling()).toBe(false);
  });

  it("Shift+Down cancels the fetch, unlocks sending at once and keeps the draft", async () => {
    const { arrive, composer, press, request, state, textarea } = delayedRecall();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(press("ArrowDown", { shiftKey: true })).toEqual({ used: false, prevented: false });
    expect(composer.recalling()).toBe(false);
    expect(state.chatInputRecall?.pending).toBeUndefined();
    await arrive();
    expect(textarea.value).toBe("Unsent request");
  });

  it("typing cancels the fetch", async () => {
    const { arrive, composer, request, textarea, type } = delayedRecall();
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    type("Unsent request, edited");
    expect(composer.recalling()).toBe(false);
    await arrive();
    expect([composer.draft(), textarea.value]).toEqual([
      "Unsent request, edited",
      "Unsent request, edited",
    ]);
  });

  it("commits text that only the textarea holds before it recalls", () => {
    const { composer, press, state, textarea } = createComposerPage();
    recordNonTranscriptInputHistory(state, "/status");
    textarea.value = "Not committed";
    textarea.setSelectionRange(0, 0);
    expect(press("ArrowUp").used).toBe(true);
    expect(textarea.value).toBe("/status");
    textarea.setSelectionRange(7, 7);
    press("ArrowDown");
    expect(composer.draft()).toBe("Not committed");
  });
});
