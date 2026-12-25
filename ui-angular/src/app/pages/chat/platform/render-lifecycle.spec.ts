import { Component, computed, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { createAngularRenderLifecycle, type AngularRenderLifecycle } from "./render-lifecycle";

let onCreate: ((lifecycle: AngularRenderLifecycle<{ text: string }>) => void) | undefined;
let initiallyPresented = true;

@Component({ selector: "test-pane", template: "<output>{{ lifecycle.snapshot().text }}</output>" })
class TestPane {
  readonly presented = signal(initiallyPresented);
  readonly source = signal({ text: "initial" });
  readonly read = vi.fn(() => ({ text: this.source().text }));
  readonly lifecycle = createAngularRenderLifecycle({
    host: this,
    presented: this.presented,
    read: this.read,
  });

  constructor() {
    onCreate?.(this.lifecycle);
  }
}

function mountPane(options: { presented?: boolean; onCreate?: typeof onCreate } = {}) {
  onCreate = options.onCreate;
  initiallyPresented = options.presented ?? true;
  const fixture = TestBed.createComponent(TestPane);
  TestBed.tick();
  const text = () => (fixture.nativeElement as HTMLElement).textContent;
  return { fixture, pane: fixture.componentInstance, text };
}

const calls = (...spies: { mock: { calls: unknown[][] } }[]) =>
  spies.map((spy) => spy.mock.calls.length);

it("accepts after-commit registration during component setup", () => {
  const observed: Array<string | null | undefined> = [];
  mountPane({
    onCreate: (lifecycle) =>
      void lifecycle.afterCommit(
        () => void observed.push(document.querySelector("output")?.textContent),
      ),
  });
  expect(observed).toEqual(["initial"]);
});

it("releases after-commit resources when deferred work completes", () => {
  const { fixture, pane } = mountPane();
  const release = vi.fn();
  let complete!: () => void;
  const cancel = pane.lifecycle.afterCommit((done) => {
    complete = done;
    return release;
  });
  TestBed.tick();
  expect(release).not.toHaveBeenCalled();
  complete();
  complete();
  cancel();
  fixture.destroy();
  expect(release).toHaveBeenCalledOnce();
});

it("runs batched callbacks after their DOM commit and fences reentrant requests", () => {
  const { pane, text } = mountPane();
  const observed: Array<string | null> = [];
  pane.source.set({ text: "committed" });
  pane.lifecycle.afterCommit(() => {
    observed.push(text());
    pane.source.set({ text: "next commit" });
    pane.lifecycle.afterCommit(() => void observed.push(text()));
  });
  pane.lifecycle.afterCommit(() => void observed.push(text()));
  expect(observed).toEqual([]);
  TestBed.tick();
  expect(observed).toEqual(["committed", "committed", "next commit"]);
});

it.each([true, false])("parks reads and preserves the DOM (initially presented: %s)", (shown) => {
  const { fixture, pane, text } = mountPane({ presented: shown });
  const output = document.querySelector("output");
  expect(text()).toBe("initial");
  pane.presented.set(false);
  TestBed.tick();
  const reads = pane.read.mock.calls.length;
  const committed = vi.fn();
  pane.lifecycle.afterCommit(committed);
  for (let count = 0; count < 5; count += 1) {
    pane.source.set({ text: `hidden ${count}` });
    pane.lifecycle.invalidate();
    TestBed.tick();
  }
  expect(calls(pane.read, committed)).toEqual([reads, 0]);
  expect(text()).toBe("initial");
  pane.presented.set(true);
  TestBed.tick();
  expect(calls(pane.read, committed)).toEqual([reads + 1, 1]);
  expect(text()).toBe("hidden 4");
  expect(document.querySelector("output")).toBe(output);
  fixture.destroy();
  const retiredReads = pane.read.mock.calls.length;
  pane.source.set({ text: "retired" });
  TestBed.tick();
  expect(pane.read).toHaveBeenCalledTimes(retiredReads);
});

it("owns deferred cleanup until completion, cancellation, parking, or disposal", () => {
  const { fixture, pane } = mountPane();
  const { lifecycle } = pane;
  const cancelled = vi.fn();
  const neverRun = vi.fn();
  const cancel = lifecycle.afterCommit(neverRun, cancelled);
  cancel();
  cancel();
  TestBed.tick();
  expect(calls(cancelled, neverRun)).toEqual([1, 0]);

  const finished = vi.fn();
  lifecycle.afterCommit((complete) => {
    complete();
    return finished;
  });
  const parked = vi.fn();
  lifecycle.afterCommit(() => parked);
  TestBed.tick();
  expect(calls(finished, parked)).toEqual([1, 0]);
  pane.presented.set(false);
  TestBed.tick();
  expect(parked).toHaveBeenCalledOnce();

  lifecycle.afterCommit(neverRun, cancelled);
  fixture.destroy();
  lifecycle.invalidate();
  lifecycle.afterCommit(neverRun, cancelled);
  TestBed.tick();
  expect(calls(cancelled, neverRun, finished, parked)).toEqual([3, 0, 1, 1]);
});

it("notifies snapshot readers once for each invalidation", () => {
  const { pane } = mountPane();
  const seen = computed(() => pane.lifecycle.snapshot());
  const before = seen();
  pane.lifecycle.invalidate();
  expect(seen()).not.toBe(before);
});
