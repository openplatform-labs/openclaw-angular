import { computed, linkedSignal, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { LOG_LEVELS } from "@ui/pages/logs/log-lines.ts";
import { createFrameClock } from "@ui/test-helpers/animation-frame-clock.ts";
import type { LogRow } from "../state/log-rows";
import { createLogTimeFormat } from "../state/log-time";
import type { LogsViewport } from "../state/logs-reader";
import { LogsStore } from "../state/logs.store";
import { LogStream } from "../view/log-stream";

export const logLines = (count: number, first = 0): LogRow[] =>
  Array.from({ length: count }, (_, index) => ({
    id: first + index,
    raw: `line ${first + index}`,
  }));

/** jsdom has no layout: the stream scrolls as far as the height of its rows allows. */
function clampScrolling(stream: HTMLElement, clientHeight: number, scrolled?: () => void): void {
  let top = 0;
  const height = () =>
    Number.parseFloat(stream.querySelector<HTMLElement>('[role="list"]')?.style.height || "0");
  const clamp = (value: number) => Math.max(0, Math.min(value, height() - clientHeight));
  Object.defineProperties(stream, {
    clientHeight: { get: () => clientHeight },
    scrollHeight: { get: height },
    scrollTop: {
      get: () => (top = clamp(top)),
      set: (value: number) => {
        top = clamp(value);
      },
    },
  });
  stream.scrollTo = (options?: ScrollToOptions | number, y?: number) => {
    const previous = stream.scrollTop;
    stream.scrollTop = typeof options === "number" ? (y ?? 0) : (options?.top ?? 0);
    if (previous !== stream.scrollTop) scrolled?.();
  };
}

type LogStreamOptions = {
  rows?: readonly LogRow[];
  autoFollow?: boolean;
  clientHeight?: number;
  rowHeight?(row: HTMLElement): number;
  scrolled?(stream: HTMLElement): void;
};

/** The list with a store that only holds values, on a clock that the test moves. */
export function mountLogStream(options: LogStreamOptions = {}) {
  const { clientHeight = 378, rowHeight = () => 20 } = options;
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"],
  });
  const clock = createFrameClock();
  vi.stubGlobal("requestAnimationFrame", clock.request);
  vi.stubGlobal("cancelAnimationFrame", clock.cancel);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(900);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains("log-stream")) return clientHeight + 2;
    return this.classList.contains("log-row") ? rowHeight(this) : 0;
  });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!this.classList.contains("log-row")) return new DOMRect(0, 0, 900, clientHeight);
    const top = Number.parseFloat(this.style.transform.replace("translateY(", ""));
    const scrolled = this.closest(".log-stream")?.scrollTop ?? 0;
    return new DOMRect(0, top - scrolled, 900, rowHeight(this));
  });

  let viewport!: LogsViewport;
  const buffer = signal<readonly LogRow[]>(options.rows ?? logLines(500));
  const needle = signal("");
  const rows = computed(() => {
    const text = needle();
    return text ? buffer().filter((row) => row.raw.includes(text)) : buffer();
  });
  const loaded = signal(true);
  const following = linkedSignal(() => options.autoFollow ?? true);
  const setAutoFollow = vi.fn((follow: boolean) => following.set(follow));
  const readerInput = vi.fn();
  const store = {
    rows,
    filterKey: computed(() => `${LOG_LEVELS.join(",")}|${needle()}`),
    autoFollow: following.asReadonly(),
    timeFormat: signal(createLogTimeFormat("en")),
    emptyMessage: computed(() => (loaded() && rows().length === 0 ? "Nothing" : null)),
    status: computed(() => ({ hasLoaded: loaded() })),
    loading: computed(() => !loaded()),
    setAutoFollow,
    readerInput,
    attachViewport: (next: LogsViewport) => {
      viewport = next;
      return () => undefined;
    },
  };
  TestBed.configureTestingModule({ providers: [{ provide: LogsStore, useValue: store }] });
  const fixture = TestBed.createComponent(LogStream);
  const root: HTMLElement = fixture.nativeElement;
  const stream = root.querySelector<HTMLElement>(".log-stream")!;
  clampScrolling(stream, clientHeight, () => options.scrolled?.(stream));
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  TestBed.tick();

  const scrolled = () => {
    stream.dispatchEvent(new Event("scroll"));
    TestBed.tick();
  };
  return {
    fixture,
    root,
    stream,
    viewport,
    buffer,
    needle,
    loaded,
    following,
    setAutoFollow,
    readerInput,
    clock,
    /** Runs frames, with the scroll event that the browser sends after each. */
    frames(count = 1, scroll = true) {
      for (let index = 0; index < count; index++) {
        vi.advanceTimersByTime(16);
        clock.flush(performance.now());
        TestBed.tick();
        if (scroll) scrolled();
      }
    },
    scrolled,
    scrollTo(top: number) {
      stream.scrollTop = top;
      scrolled();
    },
    wheel(init: WheelEventInit) {
      stream.dispatchEvent(new WheelEvent("wheel", init));
    },
    key(key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
      stream.dispatchEvent(event);
      TestBed.tick();
      return event;
    },
    /** The scroll ends, and the time passes in which it would count as the same movement. */
    expired() {
      clock.flush(performance.now());
      stream.dispatchEvent(new Event("scrollend"));
      vi.advanceTimersByTime(250);
      TestBed.tick();
    },
    end: () => stream.scrollHeight - stream.clientHeight,
    gap: () => stream.scrollHeight - stream.clientHeight - stream.scrollTop,
    row: (position: number) => stream.querySelector<HTMLElement>(`[aria-posinset="${position}"]`),
  };
}
