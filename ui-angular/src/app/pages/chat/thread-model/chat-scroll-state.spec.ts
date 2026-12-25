import { createEnvironmentInjector, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getChatSessionScrollPosition,
  saveChatSessionScrollPosition,
  scheduleCommittedChatScroll,
  type ChatScrollHost,
  type ChatScrollToEndOptions,
} from "@ui/pages/chat/scroll.ts";
import { createChatRunView } from "../run-engine";
import { createRunHost } from "../run-engine/testing/chat-run-host";
import { createChatScrollState, followChatTranscript } from "./chat-scroll-state";

let frames: Map<number, FrameRequestCallback>;
function runFrames() {
  while (frames.size > 0) {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(0));
  }
}

beforeEach(() => {
  frames = new Map();
  let id = 0;
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
    frames.set(++id, callback);
    return id;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((frame) => {
    frames.delete(frame);
  });
});
afterEach(() => vi.restoreAllMocks());

function mount(scrollTop = 1600) {
  const container = document.createElement("div");
  Object.defineProperties(container, {
    scrollHeight: { configurable: true, value: 2000 },
    clientHeight: { configurable: true, value: 400 },
  });
  container.scrollTop = scrollTop;
  const scrollToEnd = vi.fn<(options: ChatScrollToEndOptions) => boolean>(() => {
    container.scrollTop = 1600;
    return true;
  });
  const host: ChatScrollHost = {
    renderLifecycle: {
      afterCommit(effect) {
        const cleanup = effect(() => {});
        return () => cleanup?.();
      },
    },
    chatScrollElement: () => container,
    chatScrollToEnd: scrollToEnd,
    chatLastScrollTop: scrollTop,
    chatLastScrollHeight: 2000,
    chatHasAutoScrolled: true,
    chatFollowLocked: false,
    chatReadingHistory: false,
    chatNewMessagesBelow: false,
  };
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  const scroll = createChatScrollState(host, { injector });
  const moveTo = (top: number) => {
    container.scrollTop = top;
    const event = new Event("scroll");
    Object.defineProperty(event, "currentTarget", { value: container });
    scroll.handleScroll(event);
  };
  return { container, host, scroll, scrollToEnd, moveTo, destroy: () => injector.destroy() };
}

describe("chat scroll state", () => {
  it("follows new content only while the reader is at the end", () => {
    const { scroll, scrollToEnd, moveTo } = mount();
    expect(scroll.followLocked()).toBe(false);
    scroll.contentChanged();
    runFrames();
    expect(scrollToEnd).toHaveBeenCalledExactlyOnceWith({ behavior: "auto", source: "auto" });

    moveTo(1000);
    expect(scroll.followLocked()).toBe(true);
    expect(scroll.readingHistory()).toBe(true);
    expect(scroll.newMessagesBelow()).toBe(true);
    expect(scroll.canFollowEnd()).toBe(false);
    scroll.contentChanged();
    runFrames();
    expect(scrollToEnd).toHaveBeenCalledOnce();

    moveTo(1600);
    expect(scroll.followLocked()).toBe(false);
    expect(scroll.readingHistory()).toBe(false);
    expect(scroll.newMessagesBelow()).toBe(false);
  });

  it("offers the latest button only beyond the shared end boundary", () => {
    const { scroll, moveTo } = mount();
    moveTo(1592.5);
    expect(scroll.newMessagesBelow()).toBe(false);
    moveTo(1591.5);
    expect(scroll.newMessagesBelow()).toBe(true);
  });

  it("returns to the latest message and holds automatic follow until then", () => {
    const { container, scroll, scrollToEnd, moveTo } = mount();
    moveTo(500);
    scroll.scrollToLatest();
    expect(scroll.canFollowEnd()).toBe(false);
    runFrames();
    expect(scrollToEnd).toHaveBeenCalledExactlyOnceWith({ behavior: "auto", source: "manual" });
    expect(container.scrollTop).toBe(1600);
    expect(scroll.canFollowEnd()).toBe(true);
    expect(scroll.newMessagesBelow()).toBe(false);
  });

  it("retires a queued jump when the reader takes over", () => {
    const { scroll, scrollToEnd, container } = mount(500);
    scroll.scrollToLatest({ smooth: true });
    scroll.readerTookOver();
    expect(frames.size).toBe(0);
    expect(scrollToEnd).not.toHaveBeenCalled();
    expect(container.scrollTop).toBe(500);
    expect(scroll.followLocked()).toBe(true);
    scroll.readerTookOver(true);
    expect(scroll.followLocked()).toBe(true);
    container.scrollTop = 1600;
    scroll.readerTookOver(true);
    expect(scroll.followLocked()).toBe(false);
  });

  it("locks the position, and cancels queued work when destroyed", () => {
    const { host, scroll, destroy } = mount();
    scroll.contentChanged();
    scroll.lock();
    expect(frames.size).toBe(0);
    expect(scroll.followLocked()).toBe(true);
    expect(scroll.readingHistory()).toBe(false);
    scheduleCommittedChatScroll(host);
    expect(frames.size).toBe(1);
    destroy();
    expect(frames.size).toBe(0);
  });

  it("keeps one saved position for equivalent session keys", () => {
    const latest = { scrollTop: 200, anchorToEnd: false };
    saveChatSessionScrollPosition("alias", "main", { scrollTop: 100, anchorToEnd: false });
    saveChatSessionScrollPosition("alias", "agent:main:main", latest);
    expect(getChatSessionScrollPosition("alias", "main")).toEqual(latest);
  });
});

describe("following the transcript", () => {
  function open(init: { rendered?: boolean } = {}) {
    const element = document.createElement("div");
    const height = vi.fn(() => 2000);
    Object.defineProperties(element, {
      scrollHeight: { configurable: true, get: height },
      clientHeight: { configurable: true, value: 500 },
    });
    element.scrollTop = 1500;
    const scrollport = signal(init.rendered === false ? null : element);
    const scrollToEnd = vi.fn(() => {
      element.scrollTop = 1500;
      return true;
    });
    const { host } = createRunHost(null, {
      chatMessages: [{ role: "user", content: "loaded" }],
      chatHasAutoScrolled: true,
      chatLastScrollTop: 1500,
      chatScrollElement: scrollport,
      chatScrollToEnd: scrollToEnd,
    });
    const captions = signal<readonly unknown[]>([]);
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const scroll = injector.runInContext(() => {
      const state = createChatScrollState(host);
      followChatTranscript({ host, run: createChatRunView(host), captions });
      return state;
    });
    /** Renders, then runs the frames that the render asked for. */
    const render = () => {
      runFrames();
      TestBed.tick();
      runFrames();
    };
    render();
    const readHistory = () => {
      element.scrollTop = 800;
      scroll.readerTookOver();
      host.chatNewMessagesBelow = false;
      height.mockClear();
    };
    return {
      host,
      scroll,
      scrollToEnd,
      height,
      captions,
      render,
      readHistory,
      scrollport,
      element,
    };
  }

  it("does not scroll before anything changed", () => {
    expect(open().scrollToEnd).not.toHaveBeenCalled();
  });

  it("follows new messages, and the start and end of a reply", () => {
    const { host, scrollToEnd, render } = open();
    const steps = [
      () => (host.chatMessages = [...host.chatMessages, { role: "user", content: "next" }]),
      () => (host.chatStream = "First text"),
      () => (host.chatStream = null),
      () => (host.chatToolMessages = [{ role: "tool" }]),
    ];
    for (const step of steps) {
      step();
      render();
      expect(scrollToEnd).toHaveBeenCalledOnce();
      scrollToEnd.mockClear();
    }
  });

  it("leaves continuing text to its measured row without reading the viewport", () => {
    const { host, scroll, scrollToEnd, height, render } = open();
    host.chatStream = "First text";
    render();
    scrollToEnd.mockClear();
    height.mockClear();
    host.chatStream = "First text grows";
    render();
    expect(scrollToEnd).not.toHaveBeenCalled();
    expect(height).not.toHaveBeenCalled();
    expect(scroll.newMessagesBelow()).toBe(false);
    scroll.resized();
    runFrames();
    expect(scrollToEnd).toHaveBeenCalledOnce();
  });

  it("only announces what arrives while the reader is further up", () => {
    const { host, scroll, scrollToEnd, height, captions, element, render, readHistory } = open();
    host.chatStream = "First text";
    render();
    scrollToEnd.mockClear();

    readHistory();
    host.chatStream = "First text grows";
    render();
    expect(scroll.newMessagesBelow()).toBe(true);
    expect(height).not.toHaveBeenCalled();

    for (const change of [
      () => (host.chatMessages = [...host.chatMessages, { role: "assistant", content: "x" }]),
      () => captions.set(["Hello"]),
    ]) {
      readHistory();
      change();
      render();
      expect(scroll.newMessagesBelow()).toBe(true);
    }
    expect(scrollToEnd).not.toHaveBeenCalled();
    expect(element.scrollTop).toBe(800);
  });

  it("goes to the end of a transcript that is rendered after it was loaded", () => {
    const { host, scrollToEnd, scrollport, element, render } = open({ rendered: false });
    host.chatHasAutoScrolled = false;
    host.chatLoading = true;
    render();
    host.chatMessages = [{ role: "user", content: "restored" }];
    host.chatLoading = false;
    render();
    expect(scrollToEnd).not.toHaveBeenCalled();
    scrollport.set(element);
    render();
    expect(scrollToEnd).toHaveBeenCalledOnce();
    expect(host.chatHasAutoScrolled).toBe(true);
  });
});
