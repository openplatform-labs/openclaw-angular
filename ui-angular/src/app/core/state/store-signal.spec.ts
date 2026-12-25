import { TestBed } from "@angular/core/testing";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { effect } from "@angular/core";
import { storeSignal } from "./store-signal";

function counter() {
  const listeners = new Set<() => void>();
  const state = { value: 0 };
  return {
    state,
    listeners,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (value: number) => {
      state.value = value;
      listeners.forEach((listener) => listener());
    },
  };
}

describe("storeSignal", () => {
  it("notifies for a state object mutated in place", () => {
    const store = counter();
    const seen: number[] = [];
    TestBed.runInInjectionContext(() => {
      const state = storeSignal(store, () => store.state);
      effect(() => seen.push(state().value));
    });
    TestBed.tick();
    store.set(1);
    TestBed.tick();
    expect(seen).toEqual([0, 1]);
  });

  it("does not miss a publication made while subscribing", () => {
    const store = counter();
    const value = TestBed.runInInjectionContext(() =>
      storeSignal(
        {
          subscribe: (listener) => {
            store.state.value = 5;
            return store.subscribe(listener);
          },
        },
        () => store.state.value,
      ),
    );
    expect(value()).toBe(5);
  });

  it("unsubscribes on destroy and refuses to leak outside an injection context", () => {
    const store = counter();
    TestBed.runInInjectionContext(() => storeSignal(store, () => store.state.value));
    expect(store.listeners.size).toBe(1);
    TestBed.resetTestingModule();
    expect(store.listeners.size).toBe(0);
    expect(() => storeSignal(store, () => store.state.value)).toThrow();
  });
});

describe("ui/src projections", () => {
  it("are tracked by Angular effects", () => {
    const store = counter();
    const projection = projectSource(store, {
      read: (source) => source.state.value,
      subscribe: (source, notify) => source.subscribe(notify),
      equality: Object.is,
    });
    const seen: number[] = [];
    TestBed.runInInjectionContext(() => effect(() => seen.push(projection.read())));
    TestBed.tick();
    store.set(2);
    TestBed.tick();
    store.set(2);
    TestBed.tick();
    expect(seen).toEqual([0, 2]);
    projection.dispose();
    expect(store.listeners.size).toBe(0);
  });
});
