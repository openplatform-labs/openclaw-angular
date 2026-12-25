import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { ScrollStateDirective, TextOverflowDirective } from "./scroll-state";

@Component({
  imports: [ScrollStateDirective, TextOverflowDirective],
  template: `
    <div class="list" appScrollState></div>
    <div class="row" appScrollState="horizontal"></div>
    <span appTextOverflow>{{ text() }}</span>
  `,
})
class Host {
  readonly text = signal("A text");
}

const observed = new Set<Element>();
const frame = () => new Promise((resolve) => setTimeout(resolve, 40));

function measure(element: Element, sizes: Partial<Record<keyof HTMLElement, number>>): void {
  for (const [name, value] of Object.entries(sizes)) {
    Object.defineProperty(element, name, { configurable: true, writable: true, value });
  }
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe(element: Element): void {
        observed.add(element);
      }
      unobserve(element: Element): void {
        observed.delete(element);
      }
      disconnect(): void {
        observed.clear();
      }
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("scroll state", () => {
  it("marks the edges, fades only what does not fit and stops with its element", async () => {
    const fixture = TestBed.createComponent(Host);
    const element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    const list = element.querySelector(".list")!;
    const row = element.querySelector(".row")!;
    const text = element.querySelector("span")!;
    measure(list, { scrollHeight: 200, clientHeight: 100, scrollTop: 0 });
    measure(row, { scrollWidth: 100, clientWidth: 100, scrollLeft: 0 });
    measure(text, { scrollWidth: 50, clientWidth: 100, scrollLeft: 0 });
    TestBed.tick();
    await frame();
    const state = (target: Element) =>
      ["scrollable", "at-start", "at-end"].filter((name) => target.hasAttribute(`data-${name}`));
    expect(state(list)).toEqual(["scrollable", "at-start"]);
    expect(state(row)).toEqual(["at-start", "at-end"]);
    expect(text.style.maskImage).toBe("");

    measure(list, { scrollTop: 100 });
    list.dispatchEvent(new Event("scroll"));
    measure(text, { scrollWidth: 300 });
    fixture.componentInstance.text.set("A text that is too long");
    TestBed.tick();
    await frame();
    expect(state(list)).toEqual(["scrollable", "at-end"]);
    expect(text.hasAttribute("data-text-overflow")).toBe(true);

    expect(observed.size).toBe(3);
    fixture.destroy();
    expect(observed.size).toBe(0);
  });
});
