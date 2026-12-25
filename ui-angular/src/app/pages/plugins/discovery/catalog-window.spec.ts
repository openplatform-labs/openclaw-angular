import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CatalogCardTemplate, PluginCatalogGrid } from "./catalog-grid";

type Item = { id: string };
const list = (count: number, prefix = "p"): Item[] =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index}` }));

const VIEWPORT = 600;
const CARD = 60;
const GAP = 12;

const observers = new Set<() => void>();
globalThis.ResizeObserver = class {
  readonly #watched = new Set<Element>();
  constructor(callback: ResizeObserverCallback) {
    observers.add(() => {
      const entries = [...this.#watched].map((target) => {
        const { width, height } = target.getBoundingClientRect();
        return {
          target,
          contentRect: { width, height },
          borderBoxSize: [{ blockSize: height, inlineSize: width }],
        } as unknown as ResizeObserverEntry;
      });
      if (entries.length > 0) {
        callback(entries, this as unknown as ResizeObserver);
      }
    });
  }
  observe(target: Element) {
    this.#watched.add(target);
  }
  unobserve(target: Element) {
    this.#watched.delete(target);
  }
  disconnect() {
    this.#watched.clear();
  }
} as unknown as typeof ResizeObserver;

@Component({
  imports: [CatalogCardTemplate, PluginCatalogGrid],
  template: `
    <div class="content">
      <div class="plugin-catalog-results">
        <app-plugin-catalog-grid [items]="items()">
          <ng-template [appCatalogCard]="items()" let-item>
            <article [id]="item.id">
              <div class="plugin-catalog-card__content">
                <a href="#">{{ item.id }}</a>
              </div>
            </article>
          </ng-template>
        </app-plugin-catalog-grid>
      </div>
    </div>
  `,
})
class Host {
  readonly items = signal<readonly Item[]>([]);
}

let columns: number;
let cardHeight: number;
beforeEach(() => {
  columns = 2;
  cardHeight = CARD;
  Object.assign(document, {
    fonts: Object.assign(new EventTarget(), { ready: Promise.resolve(), status: "loaded" }),
  });
  const real = globalThis.getComputedStyle;
  vi.spyOn(globalThis, "getComputedStyle").mockImplementation((element, pseudo) => {
    const style = real(element, pseudo);
    if (element.classList.contains("plugin-catalog-grid")) {
      for (const [name, value] of Object.entries({
        gridTemplateColumns: Array(columns).fill("300px").join(" "),
        rowGap: `${GAP}px`,
        columnGap: "24px",
      })) {
        Object.defineProperty(style, name, { configurable: true, value });
      }
    }
    return style;
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const height = this.classList.contains("plugin-catalog-card__content")
      ? cardHeight
      : this.classList.contains("content")
        ? VIEWPORT
        : 0;
    const scrolled = this.classList.contains("plugin-catalog-grid")
      ? (this.closest(".content")?.scrollTop ?? 0)
      : 0;
    return { top: -scrolled, left: 0, width: 600, height, right: 600, bottom: height } as DOMRect;
  });
  Object.defineProperties(HTMLElement.prototype, {
    offsetHeight: { configurable: true, get: () => VIEWPORT },
    offsetWidth: { configurable: true, get: () => 600 },
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLElement.prototype, "offsetHeight");
  Reflect.deleteProperty(HTMLElement.prototype, "offsetWidth");
});

const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

async function mount(items: readonly Item[]) {
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  fixture.componentInstance.items.set(items);
  fixture.autoDetectChanges();
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      await frame();
      observers.forEach((report) => report());
      await frame();
      await fixture.whenStable();
    }
  };
  await settle();
  const viewport = root.querySelector<HTMLElement>(".content")!;
  const grid = root.querySelector<HTMLElement>("app-plugin-catalog-grid")!;
  const cells = () => [...grid.querySelectorAll<HTMLElement>('[role="listitem"]')];
  return {
    cells,
    grid,
    settle,
    ids: () => cells().map((cell) => cell.querySelector("article")!.id),
    async set(next: readonly Item[]) {
      fixture.componentInstance.items.set(next);
      await settle();
    },
    /** To a part of the whole list, from 0 to 1. */
    async scroll(part: number) {
      viewport.scrollTop = part * Number.parseFloat(grid.style.height);
      viewport.dispatchEvent(new Event("scroll"));
      await settle();
    },
  };
}

it("draws a short list in the flow of the page", async () => {
  const view = await mount(list(60));
  expect(view.cells()).toHaveLength(60);
  expect(view.grid.classList).not.toContain("plugin-catalog-grid--windowed");
  expect(view.grid.style.height).toBe("");
  expect(view.cells()[59]!.getAttribute("aria-posinset")).toBe("60");
  expect(view.cells()[59]!.style.position).toBe("");
});

it("draws of a long list what is near the visible part, and both ends", async () => {
  const view = await mount(list(400));
  const row = CARD + GAP;
  expect(view.cells().length).toBeLessThan(60);
  expect(view.ids()).toContain("p0");
  expect(view.ids()).toContain("p399");
  expect(view.ids()).not.toContain("p210");
  expect(view.cells().every((cell) => cell.getAttribute("aria-setsize") === "400")).toBe(true);
  expect(view.cells()[2]!.style.top).toBe(`${row}px`);
  await view.scroll(0.5);
  expect(view.ids()).toContain("p210");
  expect(view.ids()).toContain("p0");
  expect(view.ids()).not.toContain("p40");
});

it("keeps the card with the focus and its neighbours while scrolling away", async () => {
  const view = await mount(list(400));
  view.grid.querySelector<HTMLElement>("#p6 a")!.focus();
  await view.scroll(0.8);
  expect(view.ids()).toEqual(expect.arrayContaining(["p4", "p6", "p8"]));
  expect(document.activeElement?.textContent).toBe("p6");
});

it("draws the neighbours of the focus at once, before another Tab", async () => {
  const view = await mount(list(400));
  const last = () => view.ids().findIndex((id, at, ids) => ids[at + 1] === "p398");
  const edge = view.ids()[last()]!;
  view.grid.querySelector<HTMLElement>(`#${edge} a`)!.focus();
  expect(view.ids()).toContain(`p${Number(edge.slice(1)) + 1}`);
});

it("places cards again when the number of columns or their height changes", async () => {
  const view = await mount(list(100));
  expect(view.cells()[1]!.style.insetInlineStart).toContain("50%");
  columns = 1;
  cardHeight = 90;
  await view.settle();
  expect(view.cells()[1]!.style.top).toBe(`${90 + GAP}px`);
  await view.set(list(10, "other"));
  expect(view.ids()).toEqual(list(10, "other").map(({ id }) => id));
  expect(view.grid.style.height).toBe("");
});
