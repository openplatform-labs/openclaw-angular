import { Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messageOverflowRef, shouldCollapseUserMessage } from "./message-overflow";

describe("long messages", () => {
  it("are collapsed by their length or their lines", () => {
    expect(shouldCollapseUserMessage("a".repeat(1200))).toBe(false);
    expect(shouldCollapseUserMessage("a".repeat(1201))).toBe(true);
    expect(shouldCollapseUserMessage(Array(40).fill("a").join("\r\n"))).toBe(false);
    expect(shouldCollapseUserMessage(Array(41).fill("a").join("\r"))).toBe(true);
  });
});

const LINE = 20;
const fonts = new EventTarget();
let resize: (() => void)[] = [];

beforeEach(() => {
  resize = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly targets = new Set<Element>();
      constructor(callback: ResizeObserverCallback) {
        resize.push(() => {
          if (this.targets.size > 0) {
            callback(
              [...this.targets].map((target) => ({ target }) as unknown as ResizeObserverEntry),
              this as unknown as ResizeObserver,
            );
          }
        });
      }
      observe = (target: Element) => this.targets.add(target);
      unobserve = (target: Element) => this.targets.delete(target);
      disconnect = () => this.targets.clear();
    },
  );
  Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
  Element.prototype.checkVisibility ??= () => true;
  Range.prototype.getClientRects ??= () => Object.assign([], { item: () => null });
});
afterEach(() => {
  TestBed.resetTestingModule();
  Reflect.deleteProperty(document, "fonts");
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A message with `lines` lines of 20 px in a box of 100 px. */
function mount(lines: number, options: { plain?: boolean; presented?: boolean } = {}) {
  const size = signal(lines);
  const element = document.body.appendChild(document.createElement("div"));
  const text = element.appendChild(document.createElement("p"));
  text.textContent = "text";
  text.style.lineHeight = `${LINE}px`;
  const toggle = document.body.appendChild(document.createElement("button"));
  const height = () => size() * LINE;
  Object.defineProperties(element, {
    clientWidth: { value: 300 },
    clientHeight: { get: () => Math.min(100, height()) },
    scrollHeight: { get: height },
  });
  vi.spyOn(Range.prototype, "getClientRects").mockImplementation(() => {
    const rects = Array.from(
      { length: size() },
      (_, index) => new DOMRect(0, index * LINE + 2, 300, LINE - 4),
    );
    return Object.assign(rects, { item: (index: number) => rects[index] ?? null });
  });
  const expanded = signal(false);
  const presented = signal(options.presented ?? true);
  const ref = messageOverflowRef({
    expanded,
    presented,
    plainTextPreview: () => options.plain ?? false,
    toggle: () => toggle,
    text: () => text,
    injector: TestBed.inject(Injector),
  });
  ref(element);
  const settle = async () => {
    TestBed.tick();
    await Promise.resolve();
    await Promise.resolve();
  };
  return {
    size,
    element,
    toggle,
    expanded,
    presented,
    settle,
    clamp: () => element.style.getPropertyValue("--chat-disclosure-clamp"),
    fade: () => element.style.getPropertyValue("--chat-disclosure-fade-size"),
  };
}

describe("cutting a collapsed message", () => {
  it("cuts at the fifth line and offers to open the message", async () => {
    const { settle, clamp, fade, toggle } = mount(12);
    await settle();
    // The line starts at 80 px and its text at 82 px; the next text starts at 102 px.
    expect(Number.parseFloat(clamp())).toBeGreaterThan(85);
    expect(Number.parseFloat(clamp())).toBeLessThanOrEqual(102);
    expect(Number.parseFloat(fade())).toBeGreaterThan(0);
    expect(toggle.hidden).toBe(false);
  });

  it("hides the button while everything fits", async () => {
    const { settle, size, clamp, toggle } = mount(3);
    await settle();
    expect(clamp()).toBe("");
    expect(toggle.hidden).toBe(true);
    size.set(12);
    resize.forEach((deliver) => deliver());
    await settle();
    expect(clamp()).not.toBe("");
    expect(toggle.hidden).toBe(false);
  });

  it("shows all of an opened message, with the button to close it", async () => {
    const { settle, expanded, clamp, fade, toggle } = mount(12);
    await settle();
    expanded.set(true);
    await settle();
    expect(clamp()).toBe("");
    expect(fade()).toBe("");
    expect(toggle.hidden).toBe(false);
  });

  it("marks a preview of plain text instead of hiding the button", async () => {
    const { settle, element, toggle, expanded } = mount(12, { plain: true });
    await settle();
    expect(element.hasAttribute("data-preview-overflow")).toBe(true);
    expanded.set(true);
    await settle();
    expect(element.hasAttribute("data-preview-overflow")).toBe(false);
    expect(toggle.hidden).toBe(false);
  });

  it("measures a hidden message when it is shown, and again for loaded fonts", async () => {
    const { settle, presented, clamp, size } = mount(12, { presented: false });
    await settle();
    expect(clamp()).toBe("");
    presented.set(true);
    await settle();
    expect(clamp()).not.toBe("");
    size.set(3);
    fonts.dispatchEvent(new Event("loadingdone"));
    await settle();
    expect(clamp()).toBe("");
  });
});
