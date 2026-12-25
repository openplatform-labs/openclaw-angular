import { TestBed } from "@angular/core/testing";
import { getChatSessionScrollPosition } from "@ui/pages/chat/scroll.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  simulateTranscriptLayout,
  type TranscriptLayoutSimulation,
} from "./testing/transcript-layout";
import { mountTranscriptPane, rowViews, testRows, testViews } from "./testing/transcript-pane";

let page: TranscriptLayoutSimulation;
beforeEach(() => {
  page = simulateTranscriptLayout();
  rowViews.created.length = 0;
  rowViews.leaving.length = 0;
  rowViews.destroyed.length = 0;
  sessionStorage.clear();
  TestBed.configureTestingModule({ providers: [testViews] });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  page.restore();
});

/** Moves the reader away from the end, to the middle of the loaded rows. */
async function openInTheMiddle(count = 60) {
  const mounted = mountTranscriptPane({ rows: testRows(count) });
  await page.settle();
  await page.wheel(mounted.scroller, -count * 50);
  await page.settle();
  expect(mounted.scroll.canFollowEnd()).toBe(false);
  return mounted;
}

describe("transcript window", () => {
  it("opens at the end with only the rows around it", async () => {
    const { scroller, transcript, visible, atEnd } = mountTranscriptPane({ rows: testRows(200) });
    expect(transcript.positionSettled()).toBe(false);
    await page.settle();
    expect(transcript.positionSettled()).toBe(true);
    expect(transcript.scrollElement()).toBe(scroller);
    expect(transcript.renderedSessionKey()).toBe("agent:main:main");
    expect(atEnd()).toBe(true);
    expect(visible().at(-1)).toBe("row:199");
    expect(visible()).toHaveLength(6);
    expect(scroller.querySelectorAll(".chat-virtual-row").length).toBeLessThan(60);
    expect(scroller.scrollHeight).toBe(20_000);
  });

  it("measures rows that are not as high as estimated", async () => {
    const rows = testRows(40).map((row, index) => ({ ...row, height: 40 + (index % 5) * 90 }));
    const { scroller, visible, atEnd, top } = mountTranscriptPane({ rows });
    await page.settle();
    expect(atEnd()).toBe(true);
    expect(visible().at(-1)).toBe("row:39");
    // The first turn ends early: higher rows than expected are measured above the reader.
    for (let turn = 0; turn < 5; turn++) {
      while (scroller.scrollTop > 0) {
        await page.wheel(scroller, -300);
      }
      await page.settle();
    }
    expect(scroller.scrollTop).toBe(0);
    expect(top("row:0")).toBe(0);
    expect(top("row:2")).toBe(40 + 130);
  });

  it("keeps the element and the view of a row while its content and the list change", async () => {
    const { pane, row, visible } = await openInTheMiddle();
    const key = visible()[2]!;
    const element = row(key)!;
    const content = element.querySelector(".bubble")!;
    const others = visible().filter((candidate) => candidate !== key);
    const views = [...rowViews.created];

    pane.rows.update((rows) =>
      rows.map((value) => (value.key === key ? { ...value, text: "edited", height: 260 } : value)),
    );
    await page.settle();
    expect(row(key)).toBe(element);
    expect(element.querySelector(".bubble")).toBe(content);
    expect(content.textContent?.trim()).toBe("edited");
    expect(rowViews.destroyed).not.toContain(key);

    pane.rows.update((rows) => [...rows, ...testRows(3, rows.length)]);
    await page.settle();
    expect(row(key)).toBe(element);
    for (const other of others) {
      expect(rowViews.created.filter((created) => created === other)).toHaveLength(1);
    }
    expect(views.length).toBeGreaterThan(0);
  });

  it("destroys the views of rows that are far away or removed", async () => {
    const { pane, scroller, row } = mountTranscriptPane({ rows: testRows(300) });
    await page.settle();
    expect(row("row:299")).toBeDefined();
    for (let step = 0; step < 50; step++) {
      await page.wheel(scroller, -600);
    }
    await page.settle();
    expect(row("row:299")).toBeUndefined();
    expect(rowViews.destroyed).toContain("row:299");
    pane.rows.set(testRows(4));
    await page.settle();
    expect(scroller.querySelectorAll(".chat-virtual-row")).toHaveLength(4);
  });

  it("tells a row that it leaves while its element is still on the page", async () => {
    const { pane, fixture } = mountTranscriptPane({ rows: testRows(4) });
    await page.settle();
    expect(rowViews.leaving).toEqual([]);
    pane.rows.set(testRows(3));
    await page.settle();
    expect(rowViews.leaving).toEqual([{ key: "row:3", onPage: true }]);
    expect(rowViews.destroyed).toEqual(["row:3"]);

    rowViews.leaving.length = 0;
    pane.sessionKey.set("agent:main:other");
    await page.settle();
    expect(rowViews.leaving.map(({ key }) => key).toSorted()).toEqual(["row:0", "row:1", "row:2"]);

    rowViews.leaving.length = 0;
    fixture.destroy();
    await page.settle();
    expect(rowViews.leaving).toHaveLength(3);
  });
});

describe("reading position", () => {
  it("keeps the row under the reader in place while older messages are added above", async () => {
    const { pane, top, visible, scroller } = await openInTheMiddle();
    const key = visible()[2]!;
    const position = top(key)!;
    const scrollTop = scroller.scrollTop;

    pane.rows.update((rows) => [...testRows(40, 1000, 170), ...rows]);
    for (let frame = 0; frame < 20; frame++) {
      await page.frame();
      // Not only at the end: a reader must not see the text jump.
      expect(top(key)).toBeCloseTo(position, 0);
    }
    await page.settle();
    expect(top(key)).toBeCloseTo(position, 0);
    expect(scroller.scrollTop).toBeGreaterThan(scrollTop + 3000);
  });

  it("holds the first message when a page arrives while the reader is at the start", async () => {
    const { pane, scroller, top } = await openInTheMiddle(30);
    for (let step = 0; step < 10; step++) {
      await page.wheel(scroller, -600);
    }
    await page.settle();
    expect(scroller.scrollTop).toBe(0);
    const position = top("row:0")!;
    pane.rows.update((rows) => [...testRows(20, 1000), ...rows]);
    await page.settle();
    expect(top("row:0")).toBeCloseTo(position, 0);
    expect(scroller.scrollTop).toBeCloseTo(2000, 0);
  });

  it("stays in place when a row above the reader changes its height", async () => {
    const { pane, top, visible } = await openInTheMiddle();
    const [above, , , key] = visible();
    const position = top(key!)!;
    pane.rows.update((rows) =>
      rows.map((row) => (row.key === above ? { ...row, height: 420 } : row)),
    );
    await page.settle();
    expect(top(key!)).toBeCloseTo(position, 0);
  });

  it("does not follow new messages while the reader is further up", async () => {
    const { pane, host, top, visible, scroll } = await openInTheMiddle();
    const key = visible()[1]!;
    const position = top(key)!;
    pane.rows.update((rows) => [...rows, ...testRows(5, 500)]);
    host.chatMessages = [{ role: "assistant", content: "new" }];
    await page.settle();
    expect(top(key)).toBeCloseTo(position, 0);
    expect(scroll.newMessagesBelow()).toBe(true);
  });
});

describe("follow mode", () => {
  it("follows new messages and a growing reply at the end", async () => {
    const { pane, host, atEnd, visible, transcript, scroll } = mountTranscriptPane();
    await page.settle();
    pane.rows.update((rows) => [...rows, ...testRows(2, 500)]);
    host.chatMessages = [{ role: "user", content: "next" }];
    await page.settle();
    expect(atEnd()).toBe(true);
    expect(visible().at(-1)).toBe("row:501");

    for (const height of [200, 450, 900]) {
      pane.rows.update((rows) =>
        rows.map((row) => (row.key === "row:501" ? { ...row, height } : row)),
      );
      await page.settle();
      expect(atEnd()).toBe(true);
    }
    expect(scroll.canFollowEnd()).toBe(true);
    expect(transcript.positionSettled()).toBe(true);
  });

  it("stops when the reader scrolls up, and goes on from the latest button", async () => {
    const { pane, host, scroller, atEnd, scroll } = mountTranscriptPane();
    await page.settle();
    await page.wheel(scroller, -700);
    await page.settle();
    expect(scroll.followLocked()).toBe(true);
    expect(scroll.newMessagesBelow()).toBe(true);
    const reading = scroller.scrollTop;
    pane.rows.update((rows) => [...rows, ...testRows(4, 500)]);
    host.chatMessages = [{ role: "assistant", content: "answer" }];
    await page.settle();
    expect(scroller.scrollTop).toBe(reading);

    scroll.scrollToLatest();
    await page.settle();
    expect(atEnd()).toBe(true);
    expect(scroll.followLocked()).toBe(false);
    expect(scroll.newMessagesBelow()).toBe(false);
    pane.rows.update((rows) => [...rows, ...testRows(1, 600)]);
    host.chatMessages = [...host.chatMessages, { role: "assistant", content: "more" }];
    await page.settle();
    expect(atEnd()).toBe(true);
  });

  it("reaches the end when the rows above are corrected after the jump", async () => {
    const { pane, host, scroller, scroll, transcript, atEnd } = await openInTheMiddle();
    const { controller } = transcript;
    const jump = controller.scrollToEnd.bind(controller);
    // The engine adds height above only after it arrived, and then no longer follows the end.
    const jumped = vi.spyOn(controller, "scrollToEnd").mockImplementationOnce((request) => {
      const accepted = jump(request);
      scroller.scrollTop -= 5;
      return accepted;
    });
    scroll.scrollToLatest();
    await page.settle();
    expect(jumped.mock.calls.length).toBeGreaterThan(1);
    expect(atEnd()).toBe(true);
    pane.rows.update((rows) => [...rows, ...testRows(1, 600)]);
    host.chatMessages = [{ role: "assistant", content: "more" }];
    await page.settle();
    expect(atEnd()).toBe(true);
  });

  it("leaves a reader alone who scrolls right after the jump", async () => {
    const { scroller, transcript, atEnd } = await openInTheMiddle();
    transcript.scrollToEnd({ source: "manual" });
    await page.wheel(scroller, -400);
    const reading = scroller.scrollTop;
    await page.settle();
    expect(atEnd()).toBe(false);
    expect(scroller.scrollTop).toBe(reading);
  });

  it("follows again when the reader returns to the end", async () => {
    const { pane, host, scroller, atEnd, scroll } = mountTranscriptPane();
    await page.settle();
    await page.wheel(scroller, -700);
    await page.settle();
    await page.wheel(scroller, 700);
    await page.settle();
    expect(scroll.followLocked()).toBe(false);
    pane.rows.update((rows) => [...rows, ...testRows(2, 500)]);
    host.chatMessages = [{ role: "assistant", content: "answer" }];
    await page.settle();
    expect(atEnd()).toBe(true);
  });
});

describe("scroll restore", () => {
  it("returns to the position that each session had", async () => {
    const { pane, host, scroller, top, visible, atEnd } = await openInTheMiddle();
    const key = visible()[0]!;
    const position = top(key)!;
    const open = async (sessionKey: string, from: number) => {
      host.sessionKey = sessionKey;
      pane.sessionKey.set(sessionKey);
      pane.rows.set(testRows(60, from));
      await page.settle();
    };
    await open("agent:main:other", 100);
    expect(atEnd()).toBe(true);
    expect(visible().at(-1)).toBe("row:159");
    await page.wheel(scroller, -1200);
    await page.settle();
    const other = scroller.scrollTop;

    await open("agent:main:main", 0);
    expect(top(key)).toBeCloseTo(position, 0);
    await open("agent:main:other", 100);
    expect(scroller.scrollTop).toBeCloseTo(other, 0);
    expect(getChatSessionScrollPosition(pane.paneId, "agent:main:other")).toMatchObject({
      anchorToEnd: false,
    });
  });

  it("opens at the end again after a session was left there", async () => {
    const { pane, host, atEnd } = mountTranscriptPane({ rows: testRows(40) });
    await page.settle();
    host.sessionKey = "agent:main:other";
    pane.sessionKey.set("agent:main:other");
    await page.settle();
    host.sessionKey = "agent:main:main";
    pane.rows.set(testRows(80));
    pane.sessionKey.set("agent:main:main");
    await page.settle();
    expect(atEnd()).toBe(true);
  });
});

describe("transcript commands", () => {
  it("shows a message that is not rendered yet", async () => {
    const { transcript, row, scroller } = mountTranscriptPane({ rows: testRows(200) });
    await page.settle();
    expect(row("row:20")).toBeUndefined();
    expect(transcript.revealMessage("row:20")).toBe(true);
    await page.settle();
    const rect = row("row:20")!.getBoundingClientRect();
    expect(rect.top).toBeGreaterThanOrEqual(0);
    expect(rect.bottom).toBeLessThanOrEqual(scroller.clientHeight);
    expect(transcript.revealMessage("missing")).toBe(false);
  });

  it("scrolls to an offset and reports when it arrived", async () => {
    const { transcript, scroller } = mountTranscriptPane({ rows: testRows(100) });
    await page.settle();
    const settled = vi.fn(() => scroller.scrollTop);
    transcript.scrollToOffset(1500, settled);
    await page.settle();
    expect(settled).toHaveBeenCalledOnce();
    expect(settled).toHaveReturnedWith(1500);
  });
});

describe("transcript views", () => {
  it("makes room for a header without moving the reader", async () => {
    const { pane, scroller, top, visible } = await openInTheMiddle();
    const key = visible()[1]!;
    const position = top(key)!;
    const height = scroller.scrollHeight;
    const history = { loading: false, blocked: false, error: null, showEarlier: vi.fn() };
    pane.header.set({ view: { history }, height: 44 });
    await page.settle();
    expect(scroller.querySelector("button")?.textContent).toBe("earlier");
    expect(scroller.scrollHeight).toBe(height + 44);
    expect(top(key)).toBeCloseTo(position, 0);
    pane.header.set({ view: { history: { ...history, loading: true } }, height: 44 });
    await page.settle();
    expect(scroller.querySelector("button")?.textContent).toBe("loading");
  });

  it("asks for the row view with a clear error when none is provided", async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    expect(() => mountTranscriptPane()).toThrow(/provideTranscriptViews/u);
  });

  it("leaves nothing behind when the pane is destroyed", async () => {
    const { fixture, host, transcript } = mountTranscriptPane();
    await page.settle();
    expect(host.chatScrollElement?.()).toBeInstanceOf(HTMLElement);
    rowViews.destroyed.length = 0;
    fixture.destroy();
    await page.settle();
    expect(rowViews.destroyed.length).toBeGreaterThan(0);
    expect(host.chatScrollElement).toBeUndefined();
    expect(host.chatScrollToEnd).toBeUndefined();
    expect(() => transcript.renderSession("agent:main:main", () => undefined)).toThrow(
      "The transcript is destroyed.",
    );
  });
});
