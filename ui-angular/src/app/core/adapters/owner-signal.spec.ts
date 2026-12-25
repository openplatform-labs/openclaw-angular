import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { sameScope } from "./owner-context";
import { parkedSignal, subscribableSignal } from "./owner-signal";
import { createPageInjector } from "./testing/gateway-fixture";

function counter(count: number) {
  const listeners = new Set<() => void>();
  return {
    state: { count },
    listeners,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Mutates in place, like the owners in ui/src. */
    set(next: number) {
      this.state.count = next;
      listeners.forEach((listener) => listener());
    },
  };
}

it("follows the current owner, publishes in-place changes and releases retired owners", () => {
  const injector = createPageInjector();
  const first = counter(1);
  const second = counter(10);
  const owner = signal<ReturnType<typeof counter> | null>(first);
  const state = subscribableSignal(owner, (source) => source.state, { injector });
  expect(state()?.count).toBe(1);
  first.state.count = 2;
  TestBed.tick();
  expect(state()?.count).toBe(2);
  first.set(3);
  expect(state()?.count).toBe(3);

  owner.set(second);
  expect(state()?.count).toBe(10);
  TestBed.tick();
  expect([first.listeners.size, second.listeners.size]).toEqual([0, 1]);
  second.set(11);
  expect(state()?.count).toBe(11);
  owner.set(null);
  expect(state()).toBeUndefined();
  owner.set(second);
  TestBed.tick();
  injector.destroy();
  expect(second.listeners.size).toBe(0);
});

it("keeps the last presented value without reading while parked", () => {
  const presented = signal(false);
  const source = signal(1);
  const read = vi.fn(() => source());
  const value = parkedSignal(read, presented);
  expect(value()).toBe(1);
  source.set(2);
  expect(value()).toBe(1);
  presented.set(true);
  expect(value()).toBe(2);
  source.set(3);
  expect(value()).toBe(3);
  presented.set(false);
  expect(value()).toBe(3);
  read.mockClear();
  source.set(4);
  expect(value()).toBe(3);
  expect(read).not.toHaveBeenCalled();
  presented.set(true);
  expect(value()).toBe(4);
});

it("compares scopes by their parts", () => {
  expect(sameScope({ agent: "a", key: "k" }, { key: "k", agent: "a" })).toBe(true);
  expect(sameScope({ agent: "a" }, { agent: "b" })).toBe(false);
  expect(sameScope({ agent: undefined }, { key: undefined })).toBe(false);
  expect(sameScope(["a", 1], ["a", 1])).toBe(true);
  expect(sameScope(["a"], ["a", 1])).toBe(false);
  expect(sameScope(new Map(), new Map())).toBe(false);
});
