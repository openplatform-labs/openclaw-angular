import { signal, type TemplateRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { PRESENTATION_CHANGED_EVENT } from "@ui/lib/presentation.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { compileTranscriptSearch } from "@ui/pages/chat/chat-transcript-query.ts";
import {
  getTranscriptState,
  resetThreadPresentation,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "../engine/testing/transcript-layout";
import {
  conversation,
  mountThreadPane,
  renders,
  threadMessage,
  threadViews,
} from "./testing/thread-pane";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout();
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [threadViews] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
  resetThreadPresentation();
  resetChatThreadState();
});

describe("transcript view", () => {
  it("shows the frame first and then the messages of the session", async () => {
    const { view, texts, transcript } = mountThreadPane();
    expect(view.body()).toEqual({ kind: "loading", skeleton: undefined });
    await page.settle();
    expect(view.body().kind).toBe("rows");
    expect(texts()).toEqual([
      "question 1",
      "answer 2",
      "question 3",
      "answer 4",
      "question 5",
      "answer 6",
    ]);
    expect(transcript.positionSettled()).toBe(true);
    expect(view.directThread()).toBe(true);
    expect(view.positions().markers.length).toBeGreaterThan(0);
    expect(view.session()).toBeDefined();
  });

  it("draws the outline of a conversation until its rows are made", async () => {
    const selectedSession = {
      key: "agent:main:main",
      kind: "direct",
      updatedAt: 1,
      hasMessages: true,
    } as const;
    const { view } = mountThreadPane({ props: { selectedSession } });
    expect(view.body()).toEqual({ kind: "loading", skeleton: "conversation" });
    await page.settle();
    expect(view.body().kind).toBe("rows");
  });

  it("shows a restored transcript at once", () => {
    const { view } = mountThreadPane({ props: { restoring: true } });
    expect(view.body().kind).toBe("rows");
  });

  it("tells an empty, a loading and a searched transcript apart", async () => {
    const { view, patch } = mountThreadPane({ props: { messages: [] } });
    await page.settle();
    expect(view.body()).toEqual({ kind: "empty", header: undefined, noMessages: true });

    patch({ loading: true });
    await page.settle();
    expect(view.body()).toEqual({ kind: "loading", skeleton: undefined });

    patch({
      selectedSession: {
        key: "agent:main:main",
        kind: "direct",
        updatedAt: 1,
        hasMessages: true,
      },
    });
    await page.settle();
    expect(view.body()).toEqual({ kind: "loading", skeleton: "panel" });
    patch({ routeLoadingSkeleton: true });
    await page.settle();
    expect(view.body()).toEqual({ kind: "loading", skeleton: "route" });

    patch({ loading: false, messages: conversation(2) });
    await page.settle();
    expect(view.body().kind).toBe("rows");
  });

  it("renders only the row of the reply that is being written", async () => {
    const stream = signal("First words");
    const { texts } = mountThreadPane({
      props: {
        runActive: true,
        runWorking: true,
        runId: "run",
        streamStartedAt: 7000,
        get stream() {
          return stream();
        },
      },
    });
    await page.settle();
    expect(texts().at(-1)).toBe("First words");
    const before = new Map(renders);
    stream.set("First words and more");
    await page.settle();
    expect(texts().at(-1)).toBe("First words and more");
    const changed = [...renders].filter(([key, count]) => count !== before.get(key));
    expect(changed).toHaveLength(1);
  });

  it("keeps the rows of unchanged messages when one is added", async () => {
    const { patch, props, texts, bubble } = mountThreadPane();
    await page.settle();
    const first = bubble("question 1");
    const before = new Map(renders);
    patch({ messages: [...props().messages, threadMessage("user", "one more", 7)] });
    await page.settle();
    expect(texts().at(-1)).toBe("one more");
    expect(bubble("question 1")).toBe(first);
    const key = [...before.keys()].find((candidate) => candidate.includes("entry-1"))!;
    expect(renders.get(key)).toBe(before.get(key));
  });

  it("parks while it is hidden and catches up when it is shown", async () => {
    const owner = Object.assign(new EventTarget(), { shown: false });
    const presentation = { owner, isPresented: () => owner.shown };
    const { view, texts } = mountThreadPane({ props: { transcriptVisible: presentation } });
    await page.settle();
    expect(view.presented()).toBe(false);
    expect(view.body().kind).toBe("loading");
    owner.shown = true;
    owner.dispatchEvent(new Event(PRESENTATION_CHANGED_EVENT));
    await page.settle();
    expect(view.presented()).toBe(true);
    expect(texts()).toHaveLength(6);
  });

  it("replaces the rows of another session", async () => {
    const { patch, host, texts, view } = mountThreadPane();
    await page.settle();
    const session = view.session();
    host.sessionKey = "agent:main:other";
    patch({ sessionKey: "agent:main:other", messages: [threadMessage("user", "elsewhere", 1)] });
    await page.settle();
    expect(texts()).toEqual(["elsewhere"]);
    expect(view.session()).not.toBe(session);
  });

  it("announces a new reply, but not the ones that were there", async () => {
    const { patch, props, view } = mountThreadPane();
    await page.settle();
    expect(view.announcement()).toBeNull();
    patch({ messages: [...props().messages, threadMessage("assistant", "Fresh answer", 7)] });
    await page.settle();
    expect(view.announcement()?.text).toContain("Fresh answer");
  });
});

describe("transcript header", () => {
  const pagination = (extra = {}) => ({
    hasMore: true,
    loading: false,
    connected: true,
    error: null,
    onShowEarlier: vi.fn(),
    ...extra,
  });

  it("offers earlier messages, and blocks that while it loads or is offline", async () => {
    const first = pagination();
    const { patch, scroller } = mountThreadPane({ props: { historyPagination: first } });
    await page.settle();
    const button = () => scroller.querySelector<HTMLButtonElement>(".history")!;
    expect(button().textContent?.trim()).toBe("earlier");
    button().click();
    expect(first.onShowEarlier).toHaveBeenCalledOnce();

    for (const extra of [{ loading: true }, { connected: false, error: "offline" }]) {
      const blocked = pagination(extra);
      patch({ historyPagination: blocked });
      await page.settle();
      expect(button().textContent).not.toContain("offline");
      button().click();
      expect(blocked.onShowEarlier).not.toHaveBeenCalled();
    }
    const failed = pagination({ error: "It failed" });
    patch({ historyPagination: failed });
    await page.settle();
    expect(button().textContent?.trim()).toBe("It failed");
    button().click();
    expect(failed.onShowEarlier).toHaveBeenCalledOnce();
  });

  it("reserves the height of a supplement only without paging", async () => {
    // The header of these tests does not draw it.
    const savedInputs = {} as TemplateRef<unknown>;
    const { patch, view, transcript } = mountThreadPane({
      headerSupplement: () => ({ content: savedInputs, height: 72 }),
    });
    await page.settle();
    expect(view.body().kind).toBe("rows");
    expect(transcript.controller.scrollElement?.querySelector("div > div")).not.toBeNull();
    const inner = document.querySelector<HTMLElement>(".chat-thread-inner")!;
    expect(inner.firstElementChild).toHaveProperty("style.height", "72px");
    patch({ historyPagination: pagination() });
    await page.settle();
    expect(inner.firstElementChild).toHaveProperty("style.height", "44px");
  });

  it("hides what a side chat took over until the reader asks for it", async () => {
    const inherited = conversation(2).map((message, rawSeq) => ({
      ...message,
      __openclaw: {
        ...message.__openclaw,
        transcriptPosition: { source: "parent", rawSeq: rawSeq + 1, inherited: true },
      },
    }));
    const { texts, scroller } = mountThreadPane({
      props: {
        sessionKey: "agent:main:side",
        selectedSession: {
          key: "agent:main:side",
          kind: "direct",
          updatedAt: 1,
          createdSurface: "side-chat",
        },
        messages: [...inherited, threadMessage("user", "aside", 9)],
      },
      fields: { sessionKey: "agent:main:side" },
    });
    await page.settle();
    expect(texts()).toEqual(["aside"]);
    const button = () => scroller.querySelector<HTMLButtonElement>(".context")!;
    expect(button().textContent?.trim()).toBe("show");
    button().click();
    await page.settle();
    expect(texts()).toHaveLength(5);
    expect(button().textContent?.trim()).toBe("hide");
  });
});

describe("transcript search", () => {
  it("shows only the messages that match", async () => {
    const { view, texts, paneId } = mountThreadPane();
    await page.settle();
    const { search } = getTranscriptState(paneId);
    search.toggle();
    search.setQuery(compileTranscriptSearch("answer 4"));
    await page.settle();
    expect(texts()).toEqual(["answer 4"]);
    expect(view.noSearchMatches()).toBe(false);
    search.setQuery(compileTranscriptSearch("nothing like this"));
    await page.settle();
    expect(view.noSearchMatches()).toBe(true);
    expect(view.body()).toEqual({ kind: "empty", header: undefined, noMessages: false });
    search.close();
    await page.settle();
    expect(texts()).toHaveLength(6);
  });
});
