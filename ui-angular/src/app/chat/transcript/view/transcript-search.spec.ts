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
import { conversation, mountThreadPane, threadMessage, threadViews } from "./testing/thread-pane";
import { createTranscriptSearch } from "./transcript-search";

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

async function mount(props: Partial<TranscriptProps> = {}) {
  const pane = mountThreadPane({ props });
  await page.settle();
  const presented = signal(true);
  const restoreFocus = vi.fn();
  const { search: state } = getTranscriptState(pane.paneId);
  state.toggle(restoreFocus);
  const search = createTranscriptSearch({
    transcript: pane.transcript,
    props: pane.props,
    presented,
    injector: pane.injector,
  });
  await page.settle();
  return { ...pane, presented, restoreFocus, state, search };
}

const history = (onSearchEarlier: () => Promise<boolean>, extra = {}) => ({
  hasMore: true,
  loading: false,
  connected: true,
  error: null,
  onShowEarlier: vi.fn(),
  onSearchEarlier,
  ...extra,
});

describe("transcript search", () => {
  it("narrows the transcript and goes to its first match", async () => {
    const { search, scroller, texts } = await mount({ messages: conversation(40) });
    expect(scroller.scrollTop).toBeGreaterThan(1000);
    search.setQuery("answer");
    expect(search.query()).toBe("answer");
    await page.settle();
    expect(scroller.scrollTop).toBe(0);
    expect(texts()[0]).toBe("answer 2");
    expect(texts().every((text) => text?.startsWith("answer"))).toBe(true);
  });

  it("scrolls on to a match that is further down in its message", async () => {
    const long = threadMessage("assistant", "the needle", 3);
    const { search, scroller, bubble } = await mount({
      messages: [threadMessage("user", "hello", 1), long, ...conversation(20, 4)],
    });
    vi.spyOn(Range.prototype, "getBoundingClientRect").mockImplementation(() => {
      const top = bubble("the needle")?.getBoundingClientRect().top ?? 0;
      return new DOMRect(0, top + 2000, 100, 20);
    });
    bubble("the needle")?.setAttribute("data-height", "3000");
    search.setQuery("needle");
    await page.frame();
    await page.frame();
    bubble("the needle")!.dataset["height"] = "3000";
    await page.settle();
    const { top } = bubble("the needle")!.getBoundingClientRect();
    expect(top + 2000).toBeGreaterThanOrEqual(0);
    expect(top + 2020).toBeLessThanOrEqual(600);
    expect(scroller.scrollTop).toBeGreaterThan(1000);
  });

  it("looks through older pages until there are none", async () => {
    const older = [threadMessage("user", "the lost word", 1)];
    const pages = vi.fn<() => Promise<boolean>>();
    const { search, patch, props, texts } = await mount({
      messages: conversation(3, 11),
      historyPagination: history(pages),
    });
    expect(pages).not.toHaveBeenCalled();
    pages
      .mockResolvedValueOnce(true)
      .mockImplementationOnce(async () => {
        patch({ messages: [...older, ...props().messages] });
        return true;
      })
      .mockResolvedValue(false);
    search.setQuery("lost word");
    await page.settle();
    expect(texts()).toEqual(["the lost word"]);
    // Three from the loop, and one because the transcript has other messages than before.
    expect(pages).toHaveBeenCalledTimes(4);
  });

  it("does not page while offline, after a failure or while hidden", async () => {
    const load = vi.fn(async () => false);
    const { search, patch, presented, state } = await mount({
      historyPagination: history(load, { connected: false }),
    });
    search.setQuery("word");
    await page.settle();
    patch({ historyPagination: history(load, { error: "failed" }) });
    await state.resumeEarlierHistory?.();
    presented.set(false);
    patch({ historyPagination: history(load) });
    await state.resumeEarlierHistory?.();
    expect(load).not.toHaveBeenCalled();
    presented.set(true);
    await state.resumeEarlierHistory?.();
    expect(load).toHaveBeenCalledOnce();
  });

  it("stops paging when the search is closed", async () => {
    const answers: ((more: boolean) => void)[] = [];
    const load = vi.fn(() => new Promise<boolean>((resolve) => answers.push(resolve)));
    const { search, state, fixture, restoreFocus } = await mount({
      historyPagination: history(load),
    });
    search.setQuery("word");
    await page.frame();
    expect(load).toHaveBeenCalledOnce();
    search.close();
    await page.frame();
    expect(restoreFocus).toHaveBeenCalledOnce();
    answers[0]!(true);
    await page.settle();
    expect(load).toHaveBeenCalledOnce();
    expect(state.snapshot.open).toBe(false);
    expect(search.query()).toBe("");
    fixture.destroy();
    expect(state.resumeEarlierHistory).toBeUndefined();
  });

  it("closes on Escape, but not while text is composed", async () => {
    const { search, state } = await mount();
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", { cancelable: true, ...init });
      search.keyDown(event);
      return event;
    };
    press({ key: "a" });
    expect(press({ key: "Escape", isComposing: true }).defaultPrevented).toBe(false);
    expect(press({ key: "Escape", keyCode: 229 }).defaultPrevented).toBe(false);
    expect(state.snapshot.open).toBe(true);
    expect(press({ key: "Escape" }).defaultPrevented).toBe(true);
    expect(state.snapshot.open).toBe(false);
  });

  it("focuses the field once for a search that was just opened", async () => {
    const { search } = await mount();
    const input = document.body.appendChild(document.createElement("input"));
    search.bindInput(input);
    await Promise.resolve();
    expect(document.activeElement).toBe(input);
    input.blur();
    search.bindInput(input);
    await Promise.resolve();
    expect(document.activeElement).toBe(document.body);
  });
});
