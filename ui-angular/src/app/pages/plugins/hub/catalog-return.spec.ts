import { afterEach, expect, it } from "vitest";
import type { PluginsPageModel } from "../state/plugins-page-state";
import { CatalogReturn } from "./catalog-return";

/** The elements whose size is watched, and a report for all of them. */
const watched = new Set<Element>();
let report = () => {};
globalThis.ResizeObserver = class {
  constructor(callback: ResizeObserverCallback) {
    report = () =>
      callback(
        [...watched].map((target) => ({ target }) as unknown as ResizeObserverEntry),
        this as unknown as ResizeObserver,
      );
  }
  observe(target: Element) {
    watched.add(target);
  }
  unobserve(target: Element) {
    watched.delete(target);
  }
  disconnect() {
    watched.clear();
  }
} as unknown as typeof ResizeObserver;

afterEach(() => document.body.replaceChildren());

function mount() {
  document.body.innerHTML = '<div class="content"><div id="panel"></div></div>';
  const viewport = document.querySelector<HTMLElement>(".content")!;
  const size = { scrollHeight: 2_000, clientHeight: 500 };
  for (const name of ["scrollHeight", "clientHeight"] as const) {
    Object.defineProperty(viewport, name, { configurable: true, get: () => size[name] });
  }
  const selection = { intent: "all", category: "web", capabilities: undefined, query: "" };
  // SAFETY: CatalogReturn reads these members and nothing else.
  const page = {
    gateway: { epoch: 1 },
    discovery: { read: () => selection },
  } as unknown as PluginsPageModel;
  return {
    place: new CatalogReturn(page),
    panel: document.querySelector<HTMLElement>("#panel")!,
    selection,
    size,
    viewport,
  };
}

it("returns to the place as soon as the list is long enough", () => {
  const { panel, place, size, viewport } = mount();
  viewport.scrollTop = 800;
  place.remember(panel);
  viewport.scrollTop = 0;
  size.scrollHeight = 600;
  place.restore(panel);
  report();
  expect(viewport.scrollTop).toBe(0);
  size.scrollHeight = 2_000;
  report();
  expect(viewport.scrollTop).toBe(800);
  expect(watched.size).toBe(0);
});

it("stays at the top of another list, and restores only once", () => {
  const { panel, place, selection, viewport } = mount();
  viewport.scrollTop = 800;
  place.remember(panel);
  viewport.scrollTop = 0;
  selection.query = "calendar";
  place.restore(panel);
  report();
  expect(viewport.scrollTop).toBe(0);
  selection.query = "";
  place.restore(panel);
  report();
  expect(viewport.scrollTop).toBe(0);
});

it("gives up when the list is left before it is long enough", () => {
  const { panel, place, size, viewport } = mount();
  viewport.scrollTop = 800;
  place.remember(panel);
  viewport.scrollTop = 0;
  size.scrollHeight = 600;
  const stop = place.restore(panel);
  stop();
  size.scrollHeight = 2_000;
  report();
  expect(viewport.scrollTop).toBe(0);
});
