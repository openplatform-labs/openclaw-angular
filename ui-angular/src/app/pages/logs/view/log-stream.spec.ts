import { TestBed } from "@angular/core/testing";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { LogRow } from "../state/log-rows";
import { logLines, mountLogStream } from "../testing/log-stream-fixture";

prepareJsdomForPopovers();

const narrowScreen = () =>
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: media.includes("max-width: 640px") }),
  );

it("shows the rows in view with their place in the whole list", () => {
  const rows: LogRow[] = logLines(300);
  rows[299] = {
    id: 299,
    raw: "{}",
    time: "2026-07-21T12:00:00Z",
    level: "warn",
    subsystem: "gateway/ws",
    message: "Slow client",
  };
  const view = mountLogStream({ rows });
  view.viewport.scrollToEnd();
  view.frames(4);

  const drawn = view.stream.querySelectorAll(".log-row");
  expect(drawn.length).toBeGreaterThan(10);
  expect(drawn.length).toBeLessThan(60);
  const last = view.row(300)!;
  expect(last.getAttribute("aria-setsize")).toBe("300");
  expect(last.className).toContain("warn");
  expect(last.querySelector(".log-level")?.textContent).toBe("warn");
  expect(last.querySelector(".log-subsystem")?.getAttribute("title")).toBe("gateway/ws");
  expect(last.querySelector(".log-message")?.textContent).toBe("Slow client");
  expect(last.querySelector(".log-time")?.textContent).toMatch(/\d\d:00:00/);
  expect(view.row(299)?.querySelector(".log-message")?.textContent).toBe("line 298");
  expect(view.stream.style.getPropertyValue("--log-time-width")).toBe("11ch");
  expect(view.stream.getAttribute("aria-label")).toBe("Logs");
  expect(view.stream.tabIndex).toBe(0);
});

it("says that nothing matches in a status that is always there", () => {
  const view = mountLogStream();
  const status = view.stream.querySelector(':scope > [role="status"]')!;
  expect(status.textContent.trim()).toBe("");

  view.needle.set("nothing like this");
  TestBed.tick();
  expect(status.isConnected).toBe(true);
  expect(status.textContent).toContain("Nothing");
  expect(view.stream.querySelector('[role="list"] [role="status"]')).toBeNull();
  expect(view.stream.querySelectorAll(".log-row")).toHaveLength(0);
});

it("shows that it loads only until the first answer", () => {
  const view = mountLogStream({ rows: [] });
  view.loaded.set(false);
  TestBed.tick();
  expect(view.stream.querySelector("app-loading-state")).not.toBeNull();
  expect(view.stream.querySelector('[role="list"]')).toBeNull();

  view.loaded.set(true);
  view.buffer.set(logLines(3));
  TestBed.tick();
  view.frames(2);
  expect(view.stream.querySelector("app-loading-state")).toBeNull();
  expect(view.stream.querySelectorAll(".log-row")).toHaveLength(3);
});

it("keeps the elements of rows that stay while old rows are dropped", () => {
  const view = mountLogStream({ autoFollow: false, rows: logLines(40) });
  view.frames(2);
  const kept = view.row(5)!;
  expect(kept.textContent).toContain("line 4");
  view.buffer.set(logLines(40, 2));
  TestBed.tick();
  expect(kept.isConnected).toBe(true);
  expect(kept.getAttribute("aria-posinset")).toBe("3");
  expect(kept.dataset["index"]).toBe("2");
});

describe("rows that change their height", () => {
  function observeRows() {
    const observers: { callback: ResizeObserverCallback; targets: Set<Element> }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        readonly targets = new Set<Element>();
        constructor(callback: ResizeObserverCallback) {
          observers.push({ callback, targets: this.targets });
        }
        observe(target: Element) {
          this.targets.add(target);
        }
        unobserve(target: Element) {
          this.targets.delete(target);
        }
        disconnect() {
          this.targets.clear();
        }
      },
    );
    const heights = new WeakMap<Element, number>();
    return {
      heightOf: (row: HTMLElement) => heights.get(row) ?? 20,
      resize(row: Element) {
        heights.set(row, 31);
        const size = [{ inlineSize: 900, blockSize: 31 }];
        for (const { callback, targets } of observers) {
          if (!targets.has(row)) continue;
          callback(
            [
              {
                target: row,
                borderBoxSize: size,
                contentBoxSize: size,
                devicePixelContentBoxSize: size,
                contentRect: new DOMRect(0, 0, 900, 31),
              },
            ],
            new ResizeObserver(() => undefined),
          );
        }
      },
    };
  }

  it.each([false, true])("stays at the end while following (another in between: %s)", (queued) => {
    const { heightOf, resize } = observeRows();
    const view = mountLogStream({ rowHeight: heightOf });
    view.viewport.scrollToEnd();
    view.frames(5);
    const rows = [...view.stream.querySelectorAll(".log-row")];
    resize(rows[0]!);
    resize(rows[1]!);
    view.frames(1, false);
    if (queued) resize(rows[2]!);
    view.scrolled();
    view.frames(1, false);
    expect(view.gap()).toBeLessThan(2);

    const before = view.stream.scrollTop;
    const next = rows[queued ? 3 : 2]!;
    expect(next.isConnected).toBe(true);
    resize(next);
    view.frames(1, false);
    expect(view.stream.scrollTop).toBeGreaterThanOrEqual(before);
    view.scrolled();

    view.buffer.set(logLines(1_000));
    TestBed.tick();
    view.frames(6);
    expect(view.row(1_000)).not.toBeNull();
    expect(view.gap()).toBeLessThan(2);
  });

  it("does not move the page under a reader who scrolls, and keeps the row in place after that", () => {
    const { heightOf, resize } = observeRows();
    const view = mountLogStream({ rowHeight: heightOf, autoFollow: false });
    view.viewport.scrollToEnd();
    view.frames(5);
    view.stream.scrollTop -= 2;
    view.wheel({ deltaY: 1_000 });
    view.scrolled();
    const readerTop = view.stream.scrollTop;
    const rows = [...view.stream.querySelectorAll(".log-row")];
    resize(rows[0]!);
    resize(rows[1]!);
    view.frames(1);
    view.frames(1, false);
    expect(view.stream.scrollTop).toBe(readerTop);

    vi.advanceTimersByTime(200);
    TestBed.tick();
    resize(rows[2]!);
    view.frames(1, false);
    expect(view.stream.scrollTop).toBe(readerTop + 11);
  });
});

it("stops following when the reader leaves the end, and follows again at the end", () => {
  const view = mountLogStream();
  const { stream, setAutoFollow, following } = view;
  const wheelTo = (top: number) => {
    view.wheel({ deltaY: top - stream.scrollTop });
    view.scrollTo(top);
  };
  view.viewport.scrollToEnd();
  view.frames(4);

  // Not by the reader.
  view.scrollTo(view.end() - 200);
  view.scrollTo(view.end());
  expect(setAutoFollow).not.toHaveBeenCalled();

  wheelTo(view.end() - 1);
  expect(stream.scrollTop).toBe(view.end() - 1);
  wheelTo(view.end() - 10);
  expect(setAutoFollow).not.toHaveBeenCalled();
  wheelTo(view.end());
  view.expired();

  wheelTo(view.end() - 200);
  expect(setAutoFollow).toHaveBeenLastCalledWith(false);
  view.expired();
  const readerTop = stream.scrollTop;
  view.buffer.set(logLines(520));
  TestBed.tick();
  view.frames(4);
  expect(stream.scrollTop).toBe(readerTop);
  expect(following()).toBe(false);

  view.wheel({ deltaY: view.end() - stream.scrollTop });
  vi.advanceTimersByTime(250);
  view.scrollTo(view.end());
  view.frames(1);
  expect(following()).toBe(true);
  view.expired();

  stream.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  view.expired();
  view.scrollTo(view.end() - 200);
  expect(following()).toBe(false);
  document.dispatchEvent(new PointerEvent("pointerup"));
  view.expired();

  expect(view.key("End", { shiftKey: true }).defaultPrevented).toBe(false);
  expect(following()).toBe(false);
  expect(view.key("End").defaultPrevented).toBe(true);
  expect(following()).toBe(true);
  view.frames(4);
  view.expired();

  view.needle.set("line 51");
  TestBed.tick();
  view.frames(4);
  view.needle.set("");
  TestBed.tick();
  view.frames(8);
  expect(following()).toBe(true);
  expect(Math.abs(view.gap())).toBeLessThan(2);
  view.expired();

  following.set(false);
  TestBed.tick();
  wheelTo(view.end());
  view.frames(1);
  expect(following()).toBe(false);

  view.scrollTo(view.end() - 200);
  view.wheel({ deltaX: 80, deltaY: 0.25 });
  view.expired();
  view.scrollTo(view.end());
  expect(following()).toBe(false);

  view.wheel({ deltaY: -1_000 });
  stream.scrollTop = view.end() - 200;
  view.buffer.set(logLines(540));
  TestBed.tick();
  vi.advanceTimersByTime(16);
  TestBed.tick();
  wheelTo(view.end());
  expect(following()).toBe(true);
});

it("is at the end when the page is seen again after rows came in while it was hidden", () => {
  let scrollQueued = false;
  const view = mountLogStream({
    rows: [],
    clientHeight: 634,
    rowHeight: (row) => (Number(row.dataset["index"]) % 7 === 0 ? 92 : 42),
    scrolled: (stream) => {
      if (scrollQueued) return;
      scrollQueued = true;
      requestAnimationFrame(() => {
        scrollQueued = false;
        stream.dispatchEvent(new Event("scroll"));
      });
    },
  });
  view.loaded.set(false);
  TestBed.tick();
  view.buffer.set(logLines(500));
  view.loaded.set(true);
  TestBed.tick();
  view.viewport.scrollToEnd();
  view.frames(8, false);
  expect(view.row(500)).not.toBeNull();
  expect(view.gap()).toBeLessThan(2);

  // A hidden page gets no frames.
  view.buffer.set(logLines(1_000));
  TestBed.tick();
  expect(view.clock.frames.size).toBeGreaterThan(0);
  vi.advanceTimersByTime(5_001);
  view.frames(9, false);
  expect(view.row(1_000)).not.toBeNull();
  expect(view.gap()).toBeLessThan(2);
});

it.each([
  { input: "wheel", delayed: "first" },
  { input: "wheel", delayed: "final" },
  { input: "keyboard", delayed: "final" },
])(
  "follows again when the $delayed scroll event of the $input comes after the idle time",
  ({ input, delayed }) => {
    let height = 20;
    const view = mountLogStream({ rowHeight: () => height });
    const { stream, setAutoFollow } = view;
    view.viewport.scrollToEnd();
    view.frames(4);
    view.wheel({ deltaY: -4_000 });
    view.scrollTo(2_000);
    vi.advanceTimersByTime(300);
    expect(setAutoFollow).toHaveBeenLastCalledWith(false);

    height = 23;
    if (input === "keyboard") view.key("PageDown");
    else view.wheel({ deltaY: 1_000_000 });
    if (delayed === "final") view.scrollTo(view.end() - 500);
    stream.scrollTop = view.end();
    view.frames(3, false);
    vi.advanceTimersByTime(250);
    view.scrolled();
    view.frames(6);

    expect(view.gap()).toBeLessThan(2);
    expect(setAutoFollow).toHaveBeenLastCalledWith(true);
  },
);

describe("the reading position", () => {
  it.each([false, true])("comes back at the same row and pixel (phone: %s)", (phone) => {
    if (phone) narrowScreen();
    const rowHeight = (row: HTMLElement) => (Number(row.dataset["index"]) % 3 === 0 ? 64 : 44);
    const first = mountLogStream({ rowHeight, autoFollow: false, rows: logLines(200) });
    first.frames(3);
    first.scrollTo(3_000);
    first.frames(3);
    const anchor = first.viewport.readAnchor()!;
    expect(anchor.id).toBeGreaterThan(20);
    expect(anchor.withinRow).toBeGreaterThanOrEqual(0);
    expect(anchor.geometry !== undefined).toBe(phone);
    first.fixture.destroy();
    first.root.remove();
    TestBed.resetTestingModule();

    const second = mountLogStream({ rowHeight, autoFollow: false, rows: logLines(200, 700) });
    second.frames(2);
    second.viewport.restoreAnchor(700 + anchor.id, anchor.withinRow, anchor.geometry);
    second.frames(4);
    const restored = second.viewport.readAnchor()!;
    expect(restored.id).toBe(700 + anchor.id);
    expect(restored.withinRow).toBeCloseTo(anchor.withinRow, 0);
    expect(second.setAutoFollow).not.toHaveBeenCalled();
  });

  it("is given up when the reader scrolls first", () => {
    const view = mountLogStream({ autoFollow: false });
    view.frames(2);
    view.viewport.restoreAnchor(300, 0);
    view.wheel({ deltaY: 40 });
    expect(view.readerInput).toHaveBeenCalledOnce();
    view.frames(3);
    expect(view.stream.scrollTop).toBe(0);
  });

  it("has no anchor without rows", () => {
    expect(mountLogStream({ rows: [] }).viewport.readAnchor()).toBeNull();
  });
});
