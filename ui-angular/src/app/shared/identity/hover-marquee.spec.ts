import { Component } from "@angular/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { point, renderPage, type Page } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { HoverMarquee } from "./hover-marquee";

prepareJsdomForPopovers();

@Component({
  imports: [HoverMarquee],
  template: `
    <a href="#" class="session-row-host">
      <span><app-hover-marquee [delay]="100" [speed]="50">A long name</app-hover-marquee></span>
    </a>
  `,
})
class Host {}

@Component({
  imports: [HoverMarquee],
  template: `
    <div class="outer" #outer>
      <a href="#"
        ><app-hover-marquee [host]="outer" [delay]="100">A long name</app-hover-marquee></a
      >
      <button>Menu</button>
    </div>
  `,
})
class OtherRow {}

@Component({
  imports: [HoverMarquee],
  template: `
    <div class="outer" #outer>
      <app-hover-marquee loop [host]="outer">A long name</app-hover-marquee>
      <app-hover-marquee stationary [host]="outer">A long author</app-hover-marquee>
      <button>Menu</button>
    </div>
  `,
})
class Looping {}

let page: Page<Host>;
const label = () => page.get("app-hover-marquee");
const row = () => page.get(".session-row-host");
const moves = () => label().classList.contains("hover-marquee--scrolling");

function measure(textWidth: number, width: number): void {
  Object.defineProperty(label(), "clientWidth", { configurable: true, value: width });
  Object.defineProperty(page.get(".hover-marquee__text"), "scrollWidth", {
    configurable: true,
    value: textWidth,
  });
  label().style.whiteSpace = "nowrap";
}

it("goes there and back in a loop, while a stationary name stays", async () => {
  const other = await renderPage(Looping);
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
    other.fixture.destroy();
  });
  const [loop, still] = other.get(".outer").querySelectorAll<HTMLElement>("app-hover-marquee");
  for (const name of [loop, still]) {
    Object.defineProperty(name, "clientWidth", { configurable: true, value: 100 });
    Object.defineProperty(name?.querySelector(".hover-marquee__text"), "scrollWidth", {
      configurable: true,
      value: 150,
    });
    name!.style.whiteSpace = "nowrap";
  }
  expect(loop?.classList.contains("hover-marquee--loop")).toBe(true);
  expect(loop?.getAttribute("dir")).toBe("auto");
  other.get(".outer").dispatchEvent(new MouseEvent("pointerenter"));
  vi.advanceTimersByTime(500);
  expect(loop?.classList.contains("hover-marquee--scrolling")).toBe(true);
  // No fade is added to the way, because the fade also moves.
  expect(loop?.style.getPropertyValue("--hover-marquee-shift")).toBe("-50px");
  expect(still?.classList.contains("hover-marquee--scrolling")).toBe(false);
});

describe("HoverMarquee", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    page.fixture.destroy();
  });

  it("moves a name that is too long to its end while the mouse is on its row", () => {
    measure(150, 100);
    point(row(), "pointerenter");
    vi.advanceTimersByTime(99);
    expect(moves()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(moves()).toBe(true);
    expect(label().style.getPropertyValue("--hover-marquee-shift")).toMatch(/^-(?:50|62)px$/u);
    point(row(), "pointerleave");
    expect(moves()).toBe(false);
  });

  it("moves for the keyboard too, but not when the mouse has left again", () => {
    measure(150, 100);
    row().focus();
    vi.advanceTimersByTime(100);
    expect(moves()).toBe(true);
    row().blur();
    expect(moves()).toBe(false);
    point(row(), "pointerenter");
    point(row(), "pointerleave");
    vi.advanceTimersByTime(500);
    expect(moves()).toBe(false);
  });

  it("stays still when the name fits or motion is unwanted", () => {
    measure(90, 100);
    point(row(), "pointerenter");
    vi.advanceTimersByTime(100);
    expect(moves()).toBe(false);
    expect(label().classList.contains("hover-marquee--overflowing")).toBe(false);
    measure(150, 100);
    vi.spyOn(globalThis, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    point(row(), "pointerenter");
    vi.advanceTimersByTime(100);
    expect(moves()).toBe(false);
    expect(label().classList.contains("hover-marquee--overflowing")).toBe(true);
  });

  it("follows the row it is given", async () => {
    vi.useRealTimers();
    page.fixture.destroy();
    const other = await renderPage(OtherRow);
    vi.useFakeTimers();
    measure(150, 100);
    other.get("button").focus();
    vi.advanceTimersByTime(100);
    expect(moves()).toBe(true);
    other.fixture.destroy();
  });
});
