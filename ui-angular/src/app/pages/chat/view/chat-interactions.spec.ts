import { TestBed } from "@angular/core/testing";
import { setChatHistoryRetrying } from "@ui/pages/chat/chat-history-state.ts";
import { getTranscriptState } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { openChatView, settle } from "./testing/chat-view-fixture";

const keydown = (key: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, composed: true, ...init });
const press = (target: EventTarget, key: string, init?: KeyboardEventInit) => {
  const event = keydown(key, init);
  target.dispatchEvent(event);
  return event;
};

describe("the button for the newest message", () => {
  it("shows only while new messages are below", async () => {
    const { view, host } = await openChatView();
    expect(view.interactions.scrollToLatest()).toEqual({
      visible: false,
      label: "Scroll to latest",
    });
    host.chatNewMessagesBelow = true;
    TestBed.tick();
    expect(view.interactions.scrollToLatest().visible).toBe(true);
  });

  it("scrolls, and gives its focus to the transcript", async () => {
    const onScrollToBottom = vi.fn();
    const page = await openChatView({ onScrollToBottom });
    const { transcript, frame, composer } = page.mount();
    const button = frame.appendChild(document.createElement("button"));
    button.focus();
    page.view.interactions.onScrollToLatest(button);
    expect(onScrollToBottom).toHaveBeenCalledExactlyOnceWith({ smooth: true });
    expect(document.activeElement).toBe(transcript);
    // A click that did not move the focus leaves it where the user writes.
    composer.focus();
    page.view.interactions.onScrollToLatest(button);
    expect(document.activeElement).toBe(composer);
  });
});

describe("Escape while the user replies to a message", () => {
  const replyTarget = { messageId: "m-1", text: "Keep this quoted message" };

  async function openReply() {
    const onClearReply = vi.fn();
    const page = await openChatView({ replyTarget, onClearReply });
    return { ...page, ...page.mount(), onClearReply };
  }

  it("ends the reply once, and then goes on to others", async () => {
    const { composer, onClearReply, show } = await openReply();
    expect(press(composer, "Escape").defaultPrevented).toBe(true);
    expect(onClearReply).toHaveBeenCalledOnce();
    show({ replyTarget: null, onClearReply });
    expect(press(composer, "Escape").defaultPrevented).toBe(false);
    expect(onClearReply).toHaveBeenCalledOnce();
  });

  it.each([
    ["isComposing", { isComposing: true }],
    ["keyCode 229", { keyCode: 229 }],
  ])("leaves the reply to an input method (%s)", async (_, init) => {
    const { composer, onClearReply } = await openReply();
    expect(press(composer, "Escape", init).defaultPrevented).toBe(false);
    expect(onClearReply).not.toHaveBeenCalled();
  });

  it("leaves the reply while the composer composes, also after new props", async () => {
    const { composer, onClearReply, show } = await openReply();
    composer.focus();
    composer.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    show({ replyTarget, onClearReply, sending: false });
    expect(press(composer, "Escape").defaultPrevented).toBe(false);
    expect(onClearReply).not.toHaveBeenCalled();
    composer.blur();
    expect(press(composer, "Escape").defaultPrevented).toBe(true);
    expect(onClearReply).toHaveBeenCalledOnce();
  });

  it("does nothing after something else used the key", async () => {
    const { composer, onClearReply } = await openReply();
    composer.addEventListener("keydown", (event) => event.preventDefault());
    press(composer, "Escape");
    expect(onClearReply).not.toHaveBeenCalled();
  });
});

describe("the shortcut for the search", () => {
  const find = (target: EventTarget, init: KeyboardEventInit = {}) =>
    press(target, "f", { code: "KeyF", ctrlKey: true, ...init });

  async function openPage() {
    const page = await openChatView();
    const search = () => getTranscriptState(page.view.props().paneId).search.snapshot.open;
    return { ...page, ...page.mount(), search };
  }

  it("returns the focus to where the user was", async () => {
    const { composer, frame, search } = await openPage();
    composer.focus();
    expect(find(composer).defaultPrevented).toBe(true);
    expect(search()).toBe(true);
    composer.blur();
    find(frame);
    expect(search()).toBe(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(composer));
  });

  it("returns it to the composer when that is gone", async () => {
    const { composer, frame, search } = await openPage();
    const button = frame.appendChild(document.createElement("button"));
    button.focus();
    find(button);
    expect(search()).toBe(true);
    button.remove();
    find(frame);
    expect(search()).toBe(false);
    await vi.waitFor(() => expect(document.activeElement).toBe(composer));
  });

  it("uses the platform's key and leaves the one for the text", async () => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
    const { composer, search } = await openPage();
    expect(find(composer).defaultPrevented).toBe(false);
    expect(search()).toBe(false);
    expect(find(composer, { ctrlKey: false, metaKey: true }).defaultPrevented).toBe(true);
    expect(search()).toBe(true);
  });
});

describe("the focus of the composer", () => {
  it("goes to a plugin's composer only on request, and to the footer without any", async () => {
    const page = await openChatView();
    const { composer, footer } = page.mount();
    const { elements } = page.view;
    const plugin = footer.appendChild(document.createElement("div"));
    plugin.tabIndex = 0;
    const release = elements.replacementComposer.bind(plugin);
    elements.focusComposer();
    expect(document.activeElement).toBe(composer);
    page.view.frame.transcriptProps().onFocusComposer?.();
    expect(document.activeElement).toBe(plugin);
    release();
    composer.remove();
    page.core.composer.element.attach(document.createElement("textarea"))();
    elements.focusComposer(true);
    expect(document.activeElement).toBe(footer);
    expect(footer.getAttribute("tabindex")).toBe("-1");
    elements.releaseFooter();
    expect(footer.hasAttribute("tabindex")).toBe(false);
  });

  it("follows the link that skips the messages", async () => {
    const page = await openChatView({ suggestionComposer: false });
    const { composer } = page.mount();
    expect(page.view.interactions.skipToComposer()?.label).toBeTruthy();
    const event = new Event("click", { cancelable: true });
    page.view.interactions.onSkipToComposer(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(composer);
    page.show({ suggestionComposer: true });
    expect(page.view.interactions.skipToComposer()).toBeUndefined();
  });
});

describe("pictures and the wheel", () => {
  it("opens an inline image with a click or a key", async () => {
    const onOpenImage = vi.fn();
    const page = await openChatView({ onOpenImage, onRequestOpenImage: undefined });
    const { transcript } = page.mount();
    const src = "data:image/png;base64,cG5n";
    const trigger = document.createElement("button");
    trigger.className = "markdown-inline-image-button";
    const image = document.createElement("img");
    image.className = "markdown-inline-image";
    image.src = src;
    image.alt = "Markdown preview";
    trigger.append(image);
    transcript.append(trigger);
    press(trigger, "Enter");
    expect(onOpenImage).toHaveBeenLastCalledWith({ src, title: "Markdown preview" });
    trigger.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(onOpenImage).toHaveBeenCalledTimes(2);
  });

  it("scrolls the transcript from what stands over it", async () => {
    const page = await openChatView();
    const { footer } = page.mount();
    const thread = document.createElement("div");
    document.body.append(thread);
    onTestFinished(() => thread.remove());
    const wheel = vi.fn();
    thread.addEventListener("wheel", wheel);
    const scrollBy = vi.fn();
    Object.assign(thread, { scrollBy });
    const transcript = Object.create(page.pane.transcript, {
      scrollElement: { value: () => thread },
    });
    page.show({ transcript });
    footer.addEventListener("wheel", page.view.interactions.onWheel);
    footer.dispatchEvent(new WheelEvent("wheel", { deltaY: 40, bubbles: true, cancelable: true }));
    expect(wheel).toHaveBeenCalledOnce();
    expect(scrollBy).toHaveBeenCalledOnce();
  });
});

describe("a history that could not be read", () => {
  /** Fails to read the history until `succeed`. */
  async function openFailed(messages: unknown[] = []) {
    let answer: () => unknown = () => {
      throw new Error("The history is locked");
    };
    const page = await openChatView(messages.length > 0 ? { messages } : {}, {
      handlers: { "chat.history": () => answer(), "chat.startup": () => answer() },
    });
    await settle();
    const mounted = page.mount();
    const retry = mounted.frame.appendChild(document.createElement("button"));
    onTestFinished(page.view.elements.retry.bind(retry));
    retry.addEventListener("click", () => page.view.history.retry(retry));
    return { ...page, ...mounted, retry, answerWith: (next: () => unknown) => (answer = next) };
  }

  it("stands instead of an empty transcript, and above one with messages", async () => {
    const { view, show } = await openFailed();
    expect(view.history.notice()).toMatchObject({
      placement: "page",
      role: "alert",
      retryLabel: "Retry",
    });
    expect(view.history.notice()?.title).toBeTruthy();
    expect(view.history.notice()?.body).toBeTruthy();
    expect(view.history.transcriptShown()).toBe(false);
    show({ messages: [{ role: "assistant", content: "Cached conversation" }] });
    expect(view.history.notice()).toMatchObject({ placement: "inline", role: "status" });
    expect(view.history.transcriptShown()).toBe(true);
  });

  it("moves the focus of its button to what was read", async () => {
    const page = await openFailed();
    let finish = (_: unknown) => {};
    page.answerWith(() => new Promise((resolve) => (finish = resolve)));
    page.retry.focus();
    page.retry.click();
    page.retry.remove();
    await vi.waitFor(() => expect(document.activeElement).toBe(page.frame));
    expect(page.frame.getAttribute("tabindex")).toBe("-1");
    finish({ messages: [{ role: "assistant", content: "Hello" }], sessionId: "s" });
    await vi.waitFor(() => expect(document.activeElement).toBe(page.transcript));
    expect(page.frame.hasAttribute("tabindex")).toBe(false);
    expect(page.view.history.notice()).toBeUndefined();
  });

  it("does not take the focus back from where the user went", async () => {
    const page = await openFailed();
    let finish = (_: unknown) => {};
    page.answerWith(() => new Promise((resolve) => (finish = resolve)));
    page.retry.focus();
    page.retry.click();
    page.retry.remove();
    await vi.waitFor(() => expect(document.activeElement).toBe(page.frame));
    page.composer.focus();
    finish({ messages: [], sessionId: "s" });
    await settle();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(page.composer);
  });

  it("stays quiet while the pane tries again by itself", async () => {
    const { view, host } = await openChatView({
      messages: [{ role: "assistant", content: "Cached conversation" }],
      draft: "Unsent draft",
    });
    for (const retrying of [true, false]) {
      setChatHistoryRetrying(host, "subscription", retrying);
      TestBed.tick();
      expect(view.history.notice()).toBeUndefined();
      expect(view.history.transcriptShown()).toBe(true);
      expect(view.composerProps().draft).toBe("Unsent draft");
    }
  });

  it("does nothing when there is no failure", async () => {
    const onRefresh = vi.fn();
    const page = await openChatView({ onRefresh });
    const button = document.createElement("button");
    page.view.history.retry(button);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
