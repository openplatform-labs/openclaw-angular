import { Component, signal, viewChild, type ElementRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { createIntersectionObserver, createResizeObserver, observeResize } from "./observers";

afterEach(() => vi.unstubAllGlobals());

function resizeEntry(target: Element): ResizeObserverEntry {
  return {
    target,
    contentRect: target.getBoundingClientRect(),
    borderBoxSize: [],
    contentBoxSize: [],
    devicePixelContentBoxSize: [],
  };
}

function mockObserver(name: string) {
  const instances: Observer[] = [];
  class Observer {
    readonly targets = new Set<Element>();
    constructor(readonly deliver: ResizeObserverCallback) {
      instances.push(this);
    }
    observe = (target: Element) => this.targets.add(target);
    unobserve = (target: Element) => this.targets.delete(target);
    disconnect = () => this.targets.clear();
  }
  vi.stubGlobal(name, Observer);
  return instances;
}

it.each([
  { name: "ResizeObserver", create: createResizeObserver },
  { name: "IntersectionObserver", create: createIntersectionObserver },
])("waits for view queries, rebinds $name targets and stops with the view", ({ name, create }) => {
  const instances = mockObserver(name);
  const second = document.createElement("div");
  const replaced = signal(false);
  @Component({ template: "<div #first></div>" })
  class Host {
    readonly first = viewChild.required<ElementRef<HTMLElement>>("first");
    constructor() {
      create(
        () => (replaced() ? [second] : [this.first().nativeElement, second]),
        () => {},
      );
    }
  }
  const view = TestBed.createComponent(Host);
  view.detectChanges();
  TestBed.tick();
  const first = view.componentInstance.first().nativeElement;
  expect(instances[0]?.targets).toEqual(new Set([first, second]));
  replaced.set(true);
  TestBed.tick();
  expect(instances[0]?.targets.size).toBe(0);
  expect(instances[1]?.targets).toEqual(new Set([second]));
  view.destroy();
  expect(instances[1]?.targets.size).toBe(0);
});

it("shares delivery without mixing subscribers or keeping retired targets", async () => {
  const instances = mockObserver("ResizeObserver");
  const first = document.createElement("div");
  const second = document.createElement("div");
  const batches: Element[][] = [];
  let releaseSecond = () => {};
  const releaseFirst = observeResize([first, second], (entries) => {
    batches.push(entries.map((entry) => entry.target));
    releaseSecond();
  });
  const secondCallback = vi.fn();
  releaseSecond = observeResize([second], secondCallback);
  expect(instances).toHaveLength(1);
  const observer = instances[0]!;
  observer.deliver([resizeEntry(first), resizeEntry(second)], observer);
  expect(batches).toEqual([[first, second]]);
  expect(secondCallback).not.toHaveBeenCalled();
  expect(observer.targets).toEqual(new Set([first, second]));
  const late = vi.fn<ResizeObserverCallback>();
  const releaseLate = observeResize([second], late);
  await Promise.resolve();
  expect(late.mock.calls[0]?.[0].map((entry) => entry.target)).toEqual([second]);
  releaseFirst();
  expect(observer.targets).toEqual(new Set([second]));
  releaseLate();
  expect(observer.targets.size).toBe(0);
});

it("reports a subscriber's error without starving the others", () => {
  const instances = mockObserver("ResizeObserver");
  const report = vi.fn();
  vi.stubGlobal("reportError", report);
  const target = document.createElement("div");
  const failure = new Error("Observer callback failed");
  const stopFirst = observeResize([target], () => {
    throw failure;
  });
  const receive = vi.fn();
  const stopSecond = observeResize([target], receive);
  const observer = instances[0]!;
  observer.deliver([resizeEntry(target)], observer);
  expect(report).toHaveBeenCalledExactlyOnceWith(failure);
  expect(receive).toHaveBeenCalledOnce();
  stopFirst();
  stopSecond();
});
