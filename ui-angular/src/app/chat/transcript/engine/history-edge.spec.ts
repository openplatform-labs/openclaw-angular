import { createEnvironmentInjector, EnvironmentInjector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OlderHistory } from "../../../pages/chat/run-engine";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "./testing/transcript-layout";
import { mountTranscriptPane, testRows, testViews } from "./testing/transcript-pane";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout();
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [testViews] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
});

function olderHistory() {
  const state = {
    loading: signal(false),
    error: signal<{ message: string } | null>(null),
    autoLoadBlocked: signal(false),
    more: signal(true),
  };
  const older = {
    ...state,
    hasOlder: () => state.more(),
    load: vi.fn(async () => true),
    allowAutoLoad: vi.fn(() => state.autoLoadBlocked.set(false)),
  };
  // SAFETY: The edge uses only these members.
  return { ...state, load: older.load, older: older as unknown as OlderHistory };
}

async function open(rows = testRows(60)) {
  const history = olderHistory();
  const presented = signal(true);
  const mounted = mountTranscriptPane({
    rows,
    fields: { connected: true },
    history: { older: history.older, presented },
  });
  await page.settle();
  return { ...mounted, ...history, presented };
}

/** The scroll container of the view sends the events of the reader to the edge. */
async function wheel(mounted: Awaited<ReturnType<typeof open>>, delta: number) {
  const event = new WheelEvent("wheel", { deltaY: delta, bubbles: true });
  mounted.scroller.dispatchEvent(event);
  mounted.transcript.history?.intent(event);
  mounted.scroller.scrollTop += delta;
  await page.frame();
}

describe("older messages while scrolling", () => {
  it("loads before the reader reaches the first message, once per movement", async () => {
    const mounted = await open();
    const { load, scroller } = mounted;
    while (scroller.scrollTop > 1700) {
      await wheel(mounted, -500);
      expect(load).not.toHaveBeenCalled();
    }
    expect(scroller.scrollTop).toBeGreaterThan(1200);
    await wheel(mounted, -300);
    expect(load).toHaveBeenCalledOnce();
    await wheel(mounted, -100);
    await wheel(mounted, -100);
    expect(load).toHaveBeenCalledOnce();
  });

  it("asks again after a pause, and also where nothing can scroll", async () => {
    const mounted = await open();
    mounted.transcript.scrollToOffset(0);
    await page.settle();
    mounted.load.mockClear();
    await wheel(mounted, -50);
    expect(mounted.load).toHaveBeenCalledOnce();
    await page.wait(250);
    await wheel(mounted, -50);
    expect(mounted.load).toHaveBeenCalledTimes(2);
  });

  it("loads nothing while it loads, is offline, hidden or has no older page", async () => {
    const mounted = await open();
    mounted.transcript.scrollToOffset(0);
    await page.settle();
    mounted.load.mockClear();
    const attempts: [() => void, () => void][] = [
      [() => mounted.loading.set(true), () => mounted.loading.set(false)],
      [() => (mounted.host.connected = false), () => (mounted.host.connected = true)],
      [() => mounted.presented.set(false), () => mounted.presented.set(true)],
      [() => mounted.more.set(false), () => mounted.more.set(true)],
    ];
    for (const [block, release] of attempts) {
      block();
      await wheel(mounted, -50);
      expect(mounted.load).not.toHaveBeenCalled();
      release();
      mounted.transcript.history?.reset();
    }
    await wheel(mounted, -50);
    expect(mounted.load).toHaveBeenCalledOnce();
  });

  it("fills a viewport that is higher than the loaded rows, but only once", async () => {
    const { load, transcript, pane } = await open(testRows(3));
    transcript.history?.rendered();
    await page.settle();
    expect(load).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ readerIntent: false }));
    pane.rows.set(testRows(4));
    transcript.history?.rendered();
    await page.settle();
    expect(load).toHaveBeenCalledOnce();
    transcript.history?.allowViewportFill();
    transcript.history?.rendered();
    await page.settle();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("stops with its owner", async () => {
    const { older, load } = olderHistory();
    const { host } = await open();
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const { createTranscriptHistoryEdge } = await import("./history-edge");
    const root = document.querySelector<HTMLDivElement>("div.chat-thread")!;
    const edge = createTranscriptHistoryEdge(
      { host, older, presented: () => true, injector },
      {
        scrollElement: root,
        hasMessageRows: true,
        observedScrollTop: 0,
        isPositionSettled: true,
        isProgrammaticScroll: false,
        isMaintenanceScroll: false,
        cancelScroll: () => undefined,
      },
    );
    injector.destroy();
    edge.intent(new WheelEvent("wheel", { deltaY: -10 }));
    expect(edge.evaluate()).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });
});
