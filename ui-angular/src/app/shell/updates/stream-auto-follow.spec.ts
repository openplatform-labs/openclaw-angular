import { createEnvironmentInjector, EnvironmentInjector, Injector, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import { createStreamAutoFollow, type StreamAutoFollowOptions } from "./stream-auto-follow";

/* Port of ui/src/lib/reactive/stream-auto-follow.test.ts, and what follows from `content`. */

afterEach(() => {
  vi.useRealTimers();
});

function mountStream(options: Pick<StreamAutoFollowOptions, "identity" | "enabled" | "content">) {
  vi.useFakeTimers();
  const container = document.createElement("div");
  Object.defineProperties(container, {
    scrollHeight: { value: 1_000 },
    clientHeight: { value: 100 },
  });
  document.body.append(container);
  const owner = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  return {
    container,
    dispose: () => {
      if (!owner.destroyed) {
        owner.destroy();
      }
    },
    follow: createStreamAutoFollow({
      ...options,
      container: () => container,
      injector: owner.get(Injector),
    }),
  };
}

it("preserves reader position until forced to follow, then cancels on disposal", () => {
  let identity = "stream";
  const { container, follow, dispose } = mountStream({
    enabled: () => true,
    identity: () => identity,
  });
  try {
    document.addEventListener("scroll", follow.handleScroll, true);
    container.dispatchEvent(new Event("scroll"));
    follow.schedule();
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(0);

    follow.schedule(true);
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(1_000);

    container.scrollTop = 0;
    follow.schedule();
    identity = "replacement";
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(0);

    follow.schedule();
    dispose();
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(0);
  } finally {
    dispose();
    document.removeEventListener("scroll", follow.handleScroll, true);
    container.remove();
  }
});

it("keeps admitted following through an anchor scroll and rechecks the toggle", () => {
  let enabled = false;
  const { container, follow, dispose } = mountStream({
    enabled: () => enabled,
    identity: () => "stream",
  });
  container.scrollTop = 900;
  const scroll = vi.spyOn(container, "scrollTop", "set");
  try {
    container.addEventListener("scroll", follow.handleScroll);
    follow.schedule();
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(900);
    expect(scroll).not.toHaveBeenCalled();
    enabled = true;
    follow.schedule();
    container.scrollTop = 400;
    container.dispatchEvent(new Event("scroll"));
    scroll.mockClear();
    follow.schedule();
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(1_000);
    expect(scroll).toHaveBeenCalledExactlyOnceWith(1_000);
    container.scrollTop = 400;
    scroll.mockClear();
    follow.schedule();
    enabled = false;
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(400);
    expect(scroll).not.toHaveBeenCalled();
    enabled = true;
    follow.schedule();
    dispose();
    vi.advanceTimersByTime(20);
    expect(container.scrollTop).toBe(400);
    expect(scroll).not.toHaveBeenCalled();
  } finally {
    dispose();
    scroll.mockRestore();
    container.removeEventListener("scroll", follow.handleScroll);
    container.remove();
  }
});

it("goes to the end of a new stream, and stays there only while the person does", () => {
  const content = signal({ stream: "first", lines: 1 });
  const { container, follow, dispose } = mountStream({
    enabled: () => true,
    identity: () => content().stream,
    content,
  });
  const frame = () => {
    TestBed.tick();
    vi.advanceTimersByTime(20);
  };
  try {
    frame();
    expect(container.scrollTop).toBe(1_000);
    container.scrollTop = 0;
    follow.handleScroll();
    content.set({ stream: "first", lines: 2 });
    frame();
    expect(container.scrollTop).toBe(0);
    content.set({ stream: "second", lines: 1 });
    frame();
    expect(container.scrollTop).toBe(1_000);
  } finally {
    dispose();
    container.remove();
  }
});
