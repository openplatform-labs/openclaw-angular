import { TestBed } from "@angular/core/testing";
import { vi } from "vitest";

const WIDTH = 800;
const RAIL_HEIGHT = 100;
const FRAME_MS = 16;
/** Longer than the pause after which virtual-core takes a scroll as finished. */
const REST_FRAMES = 12;
const pixels = (value: string) => Number.parseFloat(value) || 0;
const nextTask = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener("message", () => {
      port1.close();
      resolve();
    });
    port1.start();
    port2.postMessage(undefined);
  });

type Observed = { target: Element; width: number; height: number };

/**
 * Test support only: the part of a browser that the transcript engine needs and jsdom lacks. It
 * places blocks below each other, positions the rows as `.chat-virtual-*` in
 * ui/src/styles/chat/layout.css, clamps and reports scrolling, and reports changed sizes. The
 * height of content is its `data-height`. With real messages in the rows, give `rowHeight`: every
 * row and message then has that height, and what is in it is not measured. Time advances with `frame()`.
 */
export function simulateTranscriptLayout(viewportHeight = 600, rowHeight?: number) {
  const viewport = { height: viewportHeight };
  const offsets = new WeakMap<Element, number>();
  const observers = new Set<SimulatedResizeObserver>();
  const intersections = new Set<SimulatedIntersectionObserver>();
  const scrolled = new Set<HTMLElement>();
  const scrollEnded = new Set<HTMLElement>();
  let frames = new Map<number, FrameRequestCallback>();
  let frameId = 0;

  const isScroller = (element: Element) => element.classList.contains("chat-thread");
  const isPositioned = (element: HTMLElement) =>
    element.style.position === "absolute" ||
    element.matches(".chat-virtual-block, .chat-position-rail");
  const inFlow = (element: Element): element is HTMLElement =>
    element instanceof HTMLElement && !isPositioned(element);

  function heightOf(element: Element): number {
    if (!element.isConnected) {
      return 0;
    }
    if (isScroller(element)) {
      return viewport.height;
    }
    if (element.classList.contains("chat-slot")) {
      return viewport.height;
    }
    if (element.classList.contains("chat-position-rail__marks")) {
      return RAIL_HEIGHT;
    }
    if (!(element instanceof HTMLElement)) {
      return 0;
    }
    const { height, minHeight } = element.style;
    if (height) {
      return pixels(height);
    }
    const own = element.matches(".chat-virtual-row, .chat-bubble")
      ? (rowHeight ?? element.dataset["height"])
      : element.dataset["height"];
    const natural = own
      ? Number(own)
      : [...element.children]
          .filter(inFlow)
          .reduce((sum, child) => sum + heightOf(child) + pixels(child.style.marginTop), 0);
    const minimum = /([\d.]+)px\)?$/u.exec(minHeight)?.[1];
    return Math.max(natural, Number(minimum ?? 0));
  }

  function topOf(element: Element): number {
    const parent = element.parentElement;
    if (!element.isConnected || !parent || isScroller(element)) {
      return 0;
    }
    const origin = isScroller(parent)
      ? pixels(parent.style.paddingTop) - scrollTopOf(parent)
      : topOf(parent);
    if (!(element instanceof HTMLElement)) {
      return origin;
    }
    const { top, bottom, marginTop } = element.style;
    if (isPositioned(element)) {
      const fromEnd = /^calc\(100% \+ (-?[\d.]+)px\)$/u.exec(bottom)?.[1];
      return fromEnd === undefined
        ? origin + pixels(top) + pixels(marginTop)
        : origin - Number(fromEnd) - heightOf(element);
    }
    let position = origin + pixels(marginTop);
    for (
      let sibling = element.previousElementSibling;
      sibling;
      sibling = sibling.previousElementSibling
    ) {
      if (inFlow(sibling)) {
        position += heightOf(sibling) + pixels(sibling.style.marginTop);
      }
    }
    return position;
  }

  const scrollHeightOf = (element: HTMLElement) =>
    Math.max(
      viewport.height,
      [...element.children].filter(inFlow).reduce((sum, child) => sum + heightOf(child), 0) +
        pixels(element.style.paddingTop) +
        pixels(element.style.paddingBottom),
    );
  // A shorter content moves the reader, as in a browser.
  function scrollTopOf(element: HTMLElement): number {
    const maximum = scrollHeightOf(element) - viewport.height;
    const offset = offsets.get(element) ?? 0;
    const clamped = Math.min(Math.max(0, offset), maximum);
    if (clamped !== offset) {
      offsets.set(element, clamped);
      scrolled.add(element);
    }
    return clamped;
  }
  function scrollTo(element: HTMLElement, top: number): void {
    const before = scrollTopOf(element);
    offsets.set(element, top);
    if (scrollTopOf(element) !== before) {
      scrolled.add(element);
    }
  }

  class SimulatedResizeObserver implements ResizeObserver {
    readonly #targets = new Map<Element, Observed>();
    readonly #callback: ResizeObserverCallback;

    constructor(callback: ResizeObserverCallback) {
      this.#callback = callback;
      observers.add(this);
    }
    observe(target: Element): void {
      this.#targets.set(target, { target, width: -1, height: -1 });
    }
    unobserve(target: Element): void {
      this.#targets.delete(target);
    }
    disconnect(): void {
      this.#targets.clear();
    }
    deliver(): boolean {
      const entries: ResizeObserverEntry[] = [];
      for (const observed of this.#targets.values()) {
        const width = observed.target.isConnected ? WIDTH : 0;
        const height = heightOf(observed.target);
        if (width !== observed.width || height !== observed.height) {
          Object.assign(observed, { width, height });
          const size = [{ inlineSize: width, blockSize: height }];
          entries.push({
            target: observed.target,
            borderBoxSize: size,
            contentBoxSize: size,
            devicePixelContentBoxSize: size,
            contentRect: new DOMRect(0, 0, width, height),
          });
        }
      }
      if (entries.length > 0) {
        this.#callback(entries, this);
      }
      return entries.length > 0;
    }
  }

  class SimulatedIntersectionObserver implements IntersectionObserver {
    readonly root: Element | Document | null;
    readonly rootMargin = "0px";
    readonly scrollMargin = "0px";
    readonly thresholds = [0];
    readonly #targets = new Map<Element, number>();
    readonly #callback: IntersectionObserverCallback;

    constructor(callback: IntersectionObserverCallback, options: IntersectionObserverInit = {}) {
      this.#callback = callback;
      this.root = options.root ?? null;
      intersections.add(this);
    }
    observe(target: Element): void {
      this.#targets.set(target, -1);
    }
    unobserve(target: Element): void {
      this.#targets.delete(target);
    }
    disconnect(): void {
      this.#targets.clear();
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
    deliver(): boolean {
      const rootBounds = new DOMRect(0, 0, WIDTH, viewport.height);
      const entries: IntersectionObserverEntry[] = [];
      for (const [target, before] of this.#targets) {
        const rect = rectOf.call(target);
        const shown = Math.min(rect.bottom, rootBounds.bottom) - Math.max(rect.top, 0);
        const ratio = rect.height > 0 ? Math.max(0, shown) / rect.height : 0;
        if (ratio !== before) {
          this.#targets.set(target, ratio);
          entries.push({
            target,
            boundingClientRect: rect,
            intersectionRect: rect,
            rootBounds,
            intersectionRatio: ratio,
            isIntersecting: ratio > 0,
            time: 0,
          });
        }
      }
      if (entries.length > 0) {
        this.#callback(entries, this);
      }
      return entries.length > 0;
    }
  }

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.stubGlobal("ResizeObserver", SimulatedResizeObserver);
  vi.stubGlobal("IntersectionObserver", SimulatedIntersectionObserver);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    return heightOf(this);
  });
  vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
    return heightOf(this);
  });
  const width = function (this: Element) {
    return this.isConnected ? WIDTH : 0;
  };
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(width);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(width);
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
    return this instanceof HTMLElement && isScroller(this) ? scrollHeightOf(this) : heightOf(this);
  });
  vi.spyOn(Element.prototype, "scrollTop", "get").mockImplementation(function (this: Element) {
    return this instanceof HTMLElement && isScroller(this)
      ? scrollTopOf(this)
      : (offsets.get(this) ?? 0);
  });
  vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(function (
    this: Element,
    top: number,
  ) {
    if (this instanceof HTMLElement && isScroller(this)) {
      scrollTo(this, top);
    } else {
      offsets.set(this, Math.max(0, top));
    }
  });
  const scrollMethod = function (this: Element, options?: ScrollToOptions | number) {
    if (this instanceof HTMLElement && isScroller(this) && typeof options === "object") {
      scrollTo(this, options.top ?? scrollTopOf(this));
    }
  };
  // jsdom does not implement it at all.
  Element.prototype.scrollTo ??= () => undefined;
  Element.prototype.checkVisibility ??= () => true;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  Range.prototype.getClientRects ??= () => Object.assign([], { item: () => null });
  vi.stubGlobal("CSS", { ...globalThis.CSS, highlights: new Map() });
  vi.stubGlobal("Highlight", Set);
  const addsFonts = !("fonts" in document);
  if (addsFonts) {
    Object.defineProperty(document, "fonts", { configurable: true, value: new EventTarget() });
  }
  vi.spyOn(Element.prototype, "scrollTo").mockImplementation(scrollMethod);
  const rectOf = function (this: Element) {
    return new DOMRect(0, topOf(this), this.isConnected ? WIDTH : 0, heightOf(this));
  };
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(rectOf);
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    const rects = this.isConnected ? [rectOf.call(this)] : [];
    return Object.assign(rects, { item: (index: number) => rects[index] ?? null });
  });

  vi.spyOn(Element.prototype, "checkVisibility").mockImplementation(function (this: Element) {
    return this.isConnected;
  });
  // Text fills the element that it is in.
  vi.spyOn(Range.prototype, "getBoundingClientRect").mockImplementation(function (this: Range) {
    const { commonAncestorContainer: node } = this;
    const element = node instanceof Element ? node : node.parentElement;
    return element && !this.collapsed ? rectOf.call(element) : new DOMRect();
  });

  /** One rendered frame. False when nothing happened in it. */
  async function frame(): Promise<boolean> {
    await nextTask();
    vi.advanceTimersByTime(FRAME_MS);
    const moved = [...scrolled];
    const ended = [...scrollEnded];
    scrolled.clear();
    scrollEnded.clear();
    for (const element of moved) {
      element.dispatchEvent(new Event("scroll"));
      scrollEnded.add(element);
    }
    for (const element of ended) {
      if (!scrollEnded.has(element)) {
        element.dispatchEvent(new Event("scrollend"));
      }
    }
    const due = frames;
    frames = new Map();
    for (const callback of due.values()) {
      callback(performance.now());
    }
    TestBed.tick();
    let observed = false;
    for (let pass = 0; pass < 4; pass++) {
      const delivered = [...observers].map((observer) => observer.deliver());
      if (!delivered.includes(true)) {
        break;
      }
      observed = true;
      TestBed.tick();
    }
    for (const observer of intersections) {
      observed = observer.deliver() || observed;
    }
    return moved.length > 0 || ended.length > 0 || due.size > 0 || observed;
  }

  return {
    viewport,
    frame,
    /** Frames until the page is at rest. */
    async settle(limit = 120): Promise<void> {
      let idle = 0;
      for (let count = 0; idle < REST_FRAMES; count++) {
        if (count === limit) {
          throw new Error(`The transcript still changes after ${limit} frames.`);
        }
        idle = (await frame()) ? 0 : idle + 1;
      }
    },
    async wait(milliseconds: number): Promise<void> {
      for (let passed = 0; passed < milliseconds; passed += FRAME_MS) {
        await frame();
      }
    },
    /** What a reader does with a wheel: an input event, then the scroll it causes. */
    async wheel(element: HTMLElement, delta: number): Promise<void> {
      element.dispatchEvent(
        new WheelEvent("wheel", { deltaY: delta, bubbles: true, cancelable: true }),
      );
      scrollTo(element, scrollTopOf(element) + delta);
      await frame();
    },
    restore(): void {
      // Work that is queued for a frame would block the next one, which other stubs run.
      for (let pass = 0; pass < 10 && frames.size > 0; pass++) {
        const due = frames;
        frames = new Map();
        for (const callback of due.values()) {
          callback(performance.now());
        }
      }
      vi.useRealTimers();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
      if (addsFonts) {
        Reflect.deleteProperty(document, "fonts");
      }
    },
  };
}

export type TranscriptLayoutSimulation = ReturnType<typeof simulateTranscriptLayout>;
