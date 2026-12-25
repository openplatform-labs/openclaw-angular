import { TestBed } from "@angular/core/testing";
import type { BoardTab } from "@ui/lib/board/types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { BoardTabs } from "./board-tabs";

prepareJsdomForPopovers();

const TAB_WIDTH = 100;
let rowWidth = 0;

// One observer serves the whole app, so it stays for all tests of this file.
const observers = new Set<{ targets: Set<Element>; deliver: ResizeObserverCallback }>();
vi.stubGlobal(
  "ResizeObserver",
  class {
    readonly targets = new Set<Element>();
    constructor(readonly deliver: ResizeObserverCallback) {
      observers.add(this);
    }
    observe(element: Element) {
      this.targets.add(element);
    }
    unobserve(element: Element) {
      this.targets.delete(element);
    }
    disconnect() {
      this.targets.clear();
    }
  },
);
const notifyResized = () =>
  observers.forEach(({ targets, deliver }) =>
    // SAFETY: the tabs read the target of an entry only.
    deliver([...targets].map((target) => ({ target })) as ResizeObserverEntry[], null as never),
  );

beforeEach(() => {
  rowWidth = 1000;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => rowWidth);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return new DOMRect(0, 0, this.matches("nav") ? rowWidth : TAB_WIDTH, 30);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const TABS = ["Overview", "Latency", "Errors", "Runbooks"].map((title, position): BoardTab => ({
  tabId: title.toLowerCase(),
  title,
  position,
  chatDock: "right",
}));

async function setup() {
  const fixture = TestBed.createComponent(BoardTabs);
  fixture.componentRef.setInput("tabs", TABS);
  fixture.componentRef.setInput("activeTabId", "errors");
  const element: HTMLElement = fixture.nativeElement;
  document.body.append(element);
  fixture.autoDetectChanges();
  await fixture.whenStable();
  const resize = async (width: number) => {
    rowWidth = width;
    notifyResized();
    await fixture.whenStable();
  };
  await resize(rowWidth);
  return {
    resize,
    tabs: () => [...element.querySelectorAll('[role="tab"]')],
    menu: () => element.querySelector<HTMLElement>(".board-tabs__overflow-trigger"),
  };
}

it("shows the titles as they are, and moves the tabs without room to a menu", async () => {
  const { tabs, menu, resize } = await setup();
  expect(tabs().map((tab) => tab.textContent)).toEqual(TABS.map(({ title }) => title));
  expect(menu()).toBeNull();
  await resize(250);
  expect(tabs().map((tab) => tab.textContent)).toEqual(["Overview", "Errors"]);
  expect(menu()).not.toBeNull();
});

it("hands the focus of the menu to the selected tab when every tab has room again", async () => {
  const { tabs, menu, resize } = await setup();
  await resize(250);
  menu()?.focus();
  expect(document.activeElement).toBe(menu());
  await resize(1000);
  expect(menu()).toBeNull();
  expect(document.activeElement).toBe(tabs()[2]);
});

it("takes no focus from elsewhere when the menu goes", async () => {
  const { menu, resize } = await setup();
  await resize(250);
  await resize(1000);
  expect(menu()).toBeNull();
  expect(document.activeElement).toBe(document.body);
});
