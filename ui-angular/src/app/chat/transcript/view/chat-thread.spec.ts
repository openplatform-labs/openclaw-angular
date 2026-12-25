import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import {
  getTranscriptState,
  resetThreadPresentation,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "../engine/testing/transcript-layout";
import type { TranscriptProps } from "../engine/transcript-props";
import { createThreadApplication } from "./testing/thread-context";
import { conversation, threadMessage, withProps } from "./testing/thread-fixtures";
import { ThreadViewPane } from "./testing/thread-view-pane";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout(600, 60);
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [createThreadApplication().provider] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
  resetThreadPresentation();
  resetChatThreadState();
});

async function mount(props: Partial<TranscriptProps> = {}, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(ThreadViewPane);
  let current = props;
  fixture.componentRef.setInput("props", current);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  await page.settle();
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector);
  return {
    fixture,
    pane: fixture.componentInstance,
    root,
    find,
    all: (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)],
    thread: find(".chat-thread")!,
    texts: () =>
      [...root.querySelectorAll(".chat-text")].map((text) => text.textContent?.trim() ?? ""),
    patch: async (next: Partial<TranscriptProps>) => {
      current = withProps(current, next);
      fixture.componentRef.setInput("props", current);
      await page.settle();
    },
  };
}

const older = (extra: Partial<NonNullable<TranscriptProps["historyPagination"]>> = {}) => ({
  hasMore: true,
  loading: false,
  connected: true,
  error: null,
  onShowEarlier: vi.fn(),
  ...extra,
});

describe("the messages of a session", () => {
  it("draws them in the log, in the order of the conversation", async () => {
    const { thread, texts } = await mount();
    expect(thread.getAttribute("role")).toBe("log");
    expect(thread.getAttribute("aria-label")).toBe("Chat");
    expect(thread.getAttribute("aria-live")).toBe("off");
    expect(texts()).toEqual([
      "question 1",
      "answer 2",
      "question 3",
      "answer 4",
      "question 5",
      "answer 6",
    ]);
  });

  it("draws only the rows around the reader of a long conversation", async () => {
    const { thread, all, texts } = await mount({ messages: conversation(60) });
    expect(all(".chat-virtual-row").length).toBeLessThan(60);
    expect(texts().at(-1)).toBe("answer 120");
    thread.scrollTop = 0;
    await page.settle();
    expect(texts()[0]).toBe("question 1");
    expect(texts()).not.toContain("answer 120");
  });

  it("says that there are none", async () => {
    const { find } = await mount({ messages: [] });
    expect(find(".chat-virtual-row")).toBeNull();
    expect(find(".agent-chat__empty")?.textContent?.trim()).toBe("No messages yet");
  });

  it("writes streamed text into its row and leaves the other rows alone", async () => {
    const stream = signal<string | null>("Hel");
    const props: Partial<TranscriptProps> = {
      runId: "run",
      runWorking: true,
      streamStartedAt: 10_000,
      get stream() {
        return stream();
      },
    };
    const { all, texts } = await mount(props);
    expect(texts().at(-1)).toBe("Hel");
    const before = all(".chat-text");
    stream.set("Hello there");
    await page.settle();
    expect(texts().at(-1)).toBe("Hello there");
    expect(all(".chat-text").slice(0, 6)).toEqual(before.slice(0, 6));
  });
});

describe("while a session loads", () => {
  const selectedSession = {
    key: "agent:main:main",
    kind: "direct" as const,
    updatedAt: 1,
    hasMessages: true,
  };
  const skeletons = (find: (selector: string) => HTMLElement | null) => ({
    outline: find("app-chat-conversation-loading .chat-conversation-loading") !== null,
    route: find("app-loading-state") !== null,
    panel: find("app-panel-loading-skeleton") !== null,
  });

  it("shows no outline for a session that may have no messages", async () => {
    const { find } = await mount({ loading: true, messages: [] });
    expect(skeletons(find)).toEqual({ outline: false, route: false, panel: false });
    expect(find(".agent-chat__empty")).toBeNull();
  });

  it("shows the outline of a panel, and on a phone that of a conversation", async () => {
    const desktop = await mount({ loading: true, messages: [], selectedSession });
    expect(skeletons(desktop.find)).toEqual({ outline: false, route: false, panel: true });
    expect(desktop.find(".agent-chat__empty")).toBeNull();
    const phone = await mount({ loading: true, messages: [], selectedSession }, { mobile: true });
    expect(skeletons(phone.find)).toEqual({ outline: true, route: false, panel: false });
    expect(phone.find(".chat-conversation-loading--delayed")).not.toBeNull();
    expect(phone.find("[role='status'][aria-busy='true']")?.getAttribute("aria-label")).toBe(
      "Loading conversation…",
    );
  });

  it("shows the outline of the whole page for a new address", async () => {
    const route = { loading: true, messages: [], routeLoadingSkeleton: true, selectedSession };
    const desktop = await mount(route);
    expect(skeletons(desktop.find)).toEqual({ outline: false, route: true, panel: false });
    const phone = await mount(route, { mobile: true });
    expect(skeletons(phone.find)).toEqual({ outline: true, route: false, panel: false });
    expect(phone.find(".chat-conversation-loading--delayed")).toBeNull();
    expect(phone.thread.classList.contains("chat-thread--route-loading")).toBe(true);
  });
});

describe("older messages", () => {
  it("offers them, does nothing while they load, and offers another try after a failure", async () => {
    const pagination = older();
    const { find, patch } = await mount({ historyPagination: pagination });
    const button = () => find<HTMLButtonElement>(".chat-history-boundary__action")!;
    const boundary = find(".chat-history-boundary")!;
    expect(button().getAttribute("aria-label")).toBe("Show earlier");
    button().click();
    expect(pagination.onShowEarlier).toHaveBeenCalledOnce();

    await patch({ historyPagination: { ...pagination, loading: true } });
    expect(find(".chat-history-boundary")).toBe(boundary);
    expect(boundary.classList.contains("chat-history-boundary--loading")).toBe(true);
    expect(button().getAttribute("aria-disabled")).toBe("true");
    expect(button().getAttribute("aria-busy")).toBe("true");
    button().click();
    expect(pagination.onShowEarlier).toHaveBeenCalledOnce();

    await patch({ historyPagination: { ...pagination, error: "The gateway is busy" } });
    const status = find(".chat-history-boundary__status")!;
    expect(boundary.classList.contains("chat-history-boundary--error")).toBe(true);
    expect(status.getAttribute("role")).toBe("alert");
    expect(status.title).toBe("The gateway is busy");
    expect(button().getAttribute("aria-label")).toBe("Retry earlier messages");
    button().click();
    expect(pagination.onShowEarlier).toHaveBeenCalledTimes(2);

    await patch({ historyPagination: undefined });
    expect(find(".chat-history-boundary")).toBeNull();
  });

  it("gives the focus to the conversation when the last page takes the button away", async () => {
    const pagination = older();
    const { find, patch, thread } = await mount({ historyPagination: pagination });
    find<HTMLButtonElement>(".chat-history-boundary__action")!.focus();
    await patch({ historyPagination: undefined });
    expect(document.activeElement).toBe(thread);
  });

  it("leaves the focus where the user moved it meanwhile", async () => {
    const pagination = older();
    const { find, patch } = await mount({ historyPagination: pagination });
    find<HTMLButtonElement>(".chat-history-boundary__action")!.focus();
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    await patch({ historyPagination: undefined });
    expect(document.activeElement).toBe(field);
  });
});

describe("announcements", () => {
  it("tells about a new answer, but not about the ones that were loaded", async () => {
    const { find, patch } = await mount();
    const announcement = () => find(".chat-transcript-announcement")!;
    expect(announcement().getAttribute("aria-live")).toBe("polite");
    expect(announcement().textContent?.trim()).toBe("");
    await patch({ messages: [...conversation(3), threadMessage("assistant", "a new one", 7)] });
    expect(announcement().textContent).toContain("a new one");
    await patch({ announceTranscript: false });
    expect(announcement().getAttribute("aria-live")).toBe("off");
  });
});

describe("comments on messages", () => {
  it("reserves room for their pins only where the user can comment", async () => {
    const { thread, find, patch } = await mount();
    expect(thread.classList.contains("chat-thread--annotations")).toBe(false);
    await patch({ commentAttachments: [] });
    expect(thread.classList.contains("chat-thread--annotations")).toBe(true);
    expect(find("openclaw-chat-comment-pins")).toBeNull();
    await patch({
      commentAttachments: [
        {
          id: "comment",
          mimeType: "text/plain",
          selectionAnnotation: {
            sessionKey: "agent:main:main",
            entryId: "entry-2",
            start: 0,
            end: 6,
            text: "answer",
            comment: "why?",
          },
        },
      ],
    });
    expect(thread.classList.contains("chat-thread--comment-pins")).toBe(true);
    expect(find("openclaw-chat-comment-pins")).not.toBeNull();
  });
});

describe("the search bar", () => {
  it("narrows the messages, says when nothing matches, and closes with Escape", async () => {
    const { pane, find, texts } = await mount({ messages: conversation(20) });
    const { search } = getTranscriptState(pane.paneId);
    const restoreFocus = vi.fn();
    expect(find(".agent-chat__search-bar")).toBeNull();
    search.toggle(restoreFocus);
    await vi.waitFor(async () => {
      await page.settle();
      expect(find(".agent-chat__search-bar")).not.toBeNull();
    });
    const field = find<HTMLInputElement>(".agent-chat__search-bar input")!;
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute("aria-label")).toBe("Search loaded messages");
    const type = async (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      await page.settle();
    };
    await type("answer 2");
    expect(texts()).toEqual([
      "answer 2",
      "answer 20",
      "answer 22",
      "answer 24",
      "answer 26",
      "answer 28",
    ]);
    await type("nowhere");
    expect(find(".agent-chat__empty")?.textContent?.trim()).toBe(
      "No matches in the messages loaded so far.",
    );

    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await page.settle();
    expect(find(".agent-chat__search-bar")).toBeNull();
    expect(restoreFocus).toHaveBeenCalledOnce();
    expect(texts()).toContain("question 39");
  });
});

describe("the way to the newest message", () => {
  it("shows its button only while there is something new below", async () => {
    const { find, patch, thread, pane } = await mount({ messages: conversation(40) });
    const button = find<HTMLButtonElement>(".chat-scroll-to-bottom")!;
    expect(button.inert || button.hasAttribute("inert")).toBe(true);
    expect(button.getAttribute("aria-hidden")).toBe("true");
    await page.wheel(thread, -1500);
    await page.settle();
    await patch({ messages: conversation(41) });
    pane.scroll.contentChanged();
    await page.settle();
    expect(button.dataset["visible"]).toBe("true");
    expect(button.hasAttribute("inert")).toBe(false);
    expect(button.getAttribute("aria-label")).toBe("Scroll to latest");
    button.click();
    await page.settle(400);
    expect(button.dataset["visible"]).toBe("false");
    expect(thread.scrollTop + thread.clientHeight).toBeGreaterThanOrEqual(thread.scrollHeight - 2);
  });
});
