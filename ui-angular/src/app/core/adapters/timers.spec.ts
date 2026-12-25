import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createPageInjector, mockDocumentVisibility } from "./testing/gateway-fixture";
import { createInterval, createTimeout } from "./timers";
import { createVisibleTime } from "./visible-clock";
import { createVisiblePoll } from "./visible-poll";

const NOW = 2_000_000_000;
beforeEach(() =>
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  }),
);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function reactiveTimer(create: typeof createInterval | typeof createTimeout, initial?: number) {
  const injector = createPageInjector();
  const source = signal({ delay: initial });
  const callback = vi.fn();
  create(callback, () => source().delay, { injector });
  TestBed.tick();
  return {
    dispose: () => injector.destroy(),
    advance(milliseconds: number, calls: number) {
      vi.advanceTimersByTime(milliseconds);
      expect(callback).toHaveBeenCalledTimes(calls);
    },
    setDelay(delay?: number) {
      source.set({ delay });
      TestBed.tick();
    },
  };
}

it("keeps an interval's cadence across equal refreshes, changes delay, and stops", () => {
  const timer = reactiveTimer(createInterval, 100);
  timer.advance(50, 0);
  timer.setDelay(100);
  timer.advance(50, 1);
  timer.setDelay(200);
  timer.advance(199, 1);
  timer.advance(1, 2);
  timer.dispose();
  timer.advance(1000, 2);
});

it("pauses an interval while its delay is absent", () => {
  const timer = reactiveTimer(createInterval);
  timer.advance(1000, 0);
  timer.setDelay(100);
  timer.advance(100, 1);
  timer.setDelay();
  timer.advance(1000, 1);
});

it("replaces a pending deadline, keeps the default delay, and cancels on destruction", () => {
  const injector = createPageInjector();
  const callback = vi.fn();
  const timer = createTimeout(callback, 100, { injector });
  timer.schedule(200);
  vi.advanceTimersByTime(50);
  timer.schedule(75);
  vi.advanceTimersByTime(74);
  expect(callback).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(callback).toHaveBeenCalledTimes(1);
  timer.schedule();
  vi.advanceTimersByTime(100);
  expect(callback).toHaveBeenCalledTimes(2);
  timer.schedule();
  timer.cancel();
  vi.advanceTimersByTime(100);
  timer.schedule();
  injector.destroy();
  timer.schedule();
  vi.advanceTimersByTime(100);
  expect(callback).toHaveBeenCalledTimes(2);
});

it("keeps a reactive deadline across equal refreshes and cancels when paused or destroyed", () => {
  const timer = reactiveTimer(createTimeout, 100);
  timer.advance(50, 0);
  timer.setDelay(100);
  timer.advance(50, 1);
  timer.advance(100, 1);
  timer.setDelay(200);
  timer.advance(100, 1);
  timer.setDelay(50);
  timer.advance(49, 1);
  timer.advance(1, 2);
  timer.setDelay(100);
  timer.setDelay();
  timer.advance(100, 2);
  timer.setDelay(100);
  timer.dispose();
  timer.advance(100, 2);
});

it("polls while enabled without restarting on equal updates", () => {
  const visibility = mockDocumentVisibility();
  const injector = createPageInjector();
  const tick = vi.fn();
  const source = signal({ on: false });
  const set = (on: boolean) => {
    source.set({ on });
    TestBed.tick();
  };
  createVisiblePoll(1_000, tick, { injector, enabled: () => source().on, immediate: true });
  TestBed.tick();
  expect(tick).not.toHaveBeenCalled();
  set(true);
  expect(tick).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(500);
  set(true);
  vi.advanceTimersByTime(500);
  expect(tick).toHaveBeenCalledTimes(2);
  set(false);
  visibility("hidden");
  visibility("visible");
  vi.advanceTimersByTime(1_000);
  expect(tick).toHaveBeenCalledTimes(2);
  visibility("hidden");
  set(true);
  expect(tick).toHaveBeenCalledTimes(2);
  visibility("visible");
  expect(tick).toHaveBeenCalledTimes(3);
  injector.destroy();
  vi.advanceTimersByTime(1_000);
  expect(tick).toHaveBeenCalledTimes(3);
});

it.each(["visible", "hidden"] as const)(
  "polls explicitly, pauses while hidden and catches up once (initially %s)",
  (initial) => {
    const visibility = mockDocumentVisibility(initial);
    const injector = createPageInjector();
    const tick = vi.fn();
    const poll = createVisiblePoll(1_000, tick, { injector });
    vi.advanceTimersByTime(1_000);
    expect(tick).not.toHaveBeenCalled();
    expect(poll.start()).toBe(true);
    expect(poll.start()).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(tick).toHaveBeenCalledTimes(initial === "visible" ? 1 : 0);
    tick.mockClear();
    visibility("hidden");
    vi.advanceTimersByTime(5_000);
    expect(tick).not.toHaveBeenCalled();
    visibility("visible");
    visibility("visible");
    expect(tick).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(1_000);
    expect(tick).toHaveBeenCalledTimes(2);
    poll.stop();
    visibility("hidden");
    visibility("visible");
    vi.advanceTimersByTime(1_000);
    expect(tick).toHaveBeenCalledTimes(2);
    expect(poll.start()).toBe(true);
    injector.destroy();
    expect(poll.start()).toBe(false);
    vi.advanceTimersByTime(1_000);
    expect(tick).toHaveBeenCalledTimes(2);
  },
);

it("shares one clock timer per interval, parks while hidden and releases with the last reader", () => {
  const visibility = mockDocumentVisibility();
  const first = createPageInjector();
  const second = createPageInjector();
  const times = Array.from({ length: 50 }, () => createVisibleTime(1_000, { injector: first }));
  createVisibleTime(30_000, { injector: first });
  expect(vi.getTimerCount()).toBe(2);
  expect(times[0]?.()).toBe(NOW);
  vi.advanceTimersByTime(750);
  // A late reader samples now instead of waiting for the shared tick.
  const late = createVisibleTime(1_000, { injector: second });
  expect(late()).toBe(NOW + 750);
  expect(times[0]?.()).toBe(NOW);
  vi.advanceTimersByTime(250);
  expect([late(), times[0]?.()]).toEqual([NOW + 1_000, NOW + 1_000]);

  visibility("hidden");
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(60_000);
  expect(late()).toBe(NOW + 1_000);
  visibility("visible");
  visibility("visible");
  expect(late()).toBe(NOW + 61_000);
  expect(vi.getTimerCount()).toBe(2);

  first.destroy();
  expect(vi.getTimerCount()).toBe(1);
  second.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

it("runs the clock only while its value is shown", () => {
  mockDocumentVisibility();
  const injector = createPageInjector();
  const active = signal(false);
  const time = createVisibleTime(1_000, { injector, active });
  TestBed.tick();
  expect(vi.getTimerCount()).toBe(0);
  expect(time()).toBe(NOW);
  active.set(true);
  TestBed.tick();
  vi.advanceTimersByTime(2_000);
  expect(time()).toBe(NOW + 2_000);
  active.set(false);
  TestBed.tick();
  expect(vi.getTimerCount()).toBe(0);
});
