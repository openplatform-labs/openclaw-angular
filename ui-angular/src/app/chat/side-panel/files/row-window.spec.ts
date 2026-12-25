import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { eventually } from "../../media/previews/testing/preview-page";
import { createScrollRestore } from "./restore-scroll";
import { createRowWindow } from "./row-window";
import { stubResize } from "./testing/layout";

beforeEach(() => {
  stubResize();
});

const files = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ key: `file-${index}`, directory: false }));

/** jsdom has no layout. The viewport shows ten rows of the estimated height. */
function mountRows(initial: readonly { key: string; directory: boolean }[]) {
  const rows = signal(initial);
  const selected = signal<string | undefined>(undefined);
  const active = signal(true);
  const viewport = document.createElement("div");
  const content = document.createElement("div");
  const list = document.createElement("div");
  content.append(list);
  viewport.append(content);
  document.body.append(viewport);
  onTestFinished(() => viewport.remove());
  Object.defineProperties(viewport, {
    offsetHeight: { value: 280 },
    offsetWidth: { value: 240 },
  });
  const injector = createPageInjector();
  const window = createRowWindow(
    { rows, selectedKey: selected, active },
    { list: () => list, viewport: () => viewport, content: () => content },
    { injector },
  );
  TestBed.tick();
  const indexes = () => window.rows().map(({ index }) => index);
  return { window, rows, selected, active, viewport, indexes, injector };
}

describe("a long list of files", () => {
  it("is complete when it is short or has folders", () => {
    const { window, rows } = mountRows(files(99));
    expect(window.height()).toBeNull();
    expect(window.rows()).toHaveLength(99);
    expect(window.rows()[5]).toMatchObject({ index: 5, top: null, position: null, setSize: null });
    rows.set([...files(300), { key: "docs", directory: true }]);
    TestBed.tick();
    expect(window.height()).toBeNull();
    expect(window.rows()).toHaveLength(301);
  });

  it("keeps the ends, the selection, the focus with its neighbours and held rows", () => {
    const { window, selected, rows, indexes } = mountRows(files(500));
    expect(indexes().length).toBeLessThan(40);
    expect(indexes()).toEqual(expect.arrayContaining([0, 499]));
    expect(window.height()).toBe(500 * 28);
    expect(window.rows().at(-1)).toMatchObject({ position: 500, setSize: 500, top: 499 * 28 });
    selected.set("file-250");
    window.focusRow("file-100");
    const release = window.holdRow("file-400");
    const releaseAgain = window.holdRow("file-400");
    TestBed.tick();
    expect(indexes()).toEqual(expect.arrayContaining([99, 100, 101, 250, 400]));
    release();
    release();
    TestBed.tick();
    expect(indexes()).toContain(400);
    releaseAgain();
    TestBed.tick();
    expect(indexes()).not.toContain(400);
    // The focus follows the file, not its place.
    rows.update((current) => current.slice(50));
    TestBed.tick();
    expect(window.rows().map(({ row }) => row.key)).toEqual(
      expect.arrayContaining(["file-99", "file-100", "file-101", "file-250"]),
    );
  });

  it("shows other rows after scrolling", async () => {
    const { viewport, indexes, injector } = mountRows(files(500));
    await eventually(() => expect(indexes()).toContain(9));
    viewport.scrollTop = 200 * 28;
    viewport.dispatchEvent(new Event("scroll"));
    await eventually(() => expect(indexes()).toEqual(expect.arrayContaining([0, 200, 209, 499])));
    expect(indexes()).not.toContain(100);
    injector.destroy();
    const before = indexes();
    viewport.scrollTop = 0;
    viewport.dispatchEvent(new Event("scroll"));
    TestBed.tick();
    expect(indexes()).toEqual(before);
  });
});

describe("a saved scroll position", () => {
  it("is set once for each place, and again after the element was hidden", () => {
    const target = document.createElement("div");
    const place = signal<string | null>("a");
    const top = signal(40);
    createScrollRestore(
      () => (place() === null ? null : { identity: [place()], target, top: top() }),
      { injector: createPageInjector() },
    );
    TestBed.tick();
    expect(target.scrollTop).toBe(40);
    target.scrollTop = 90;
    top.set(60);
    TestBed.tick();
    expect(target.scrollTop).toBe(90);
    place.set("b");
    TestBed.tick();
    expect(target.scrollTop).toBe(60);
    target.scrollTop = 5;
    place.set(null);
    TestBed.tick();
    place.set("b");
    TestBed.tick();
    expect(target.scrollTop).toBe(60);
  });
});
