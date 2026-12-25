import { computed, DestroyRef, effect } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "./owner-context";

/** Runs while `delay` returns a number. An equal delay keeps the running cadence. */
export function createInterval(
  callback: () => void,
  delay: () => number | undefined,
  options?: AdapterOptions,
): void {
  const injector = adapterInjector(createInterval, options);
  const current = computed(delay);
  effect(
    (onCleanup) => {
      const milliseconds = current();
      if (milliseconds === undefined) {
        return;
      }
      const timer = globalThis.setInterval(callback, milliseconds);
      onCleanup(() => globalThis.clearInterval(timer));
    },
    { injector },
  );
}

export type TimeoutHandle = {
  cancel(this: void): void;
  /** Replaces the pending deadline. Without an argument it uses the configured delay. */
  schedule(this: void, delay?: number): void;
};

/** A single deadline. A function delay arms it reactively; undefined cancels it. */
export function createTimeout(
  callback: () => void,
  milliseconds: number | (() => number | undefined) = 0,
  options?: AdapterOptions,
): TimeoutHandle {
  const injector = adapterInjector(createTimeout, options);
  let timer: ReturnType<typeof globalThis.setTimeout> | undefined;
  let destroyed = false;
  const cancel = () => {
    globalThis.clearTimeout(timer);
    timer = undefined;
  };
  const arm = (delay: number) => {
    cancel();
    if (destroyed) {
      return;
    }
    timer = globalThis.setTimeout(() => {
      timer = undefined;
      callback();
    }, delay);
  };
  if (typeof milliseconds === "function") {
    const current = computed(milliseconds);
    effect(
      (onCleanup) => {
        const delay = current();
        if (delay !== undefined) {
          arm(delay);
        }
        onCleanup(cancel);
      },
      { injector },
    );
  }
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    cancel();
  });
  return {
    cancel,
    schedule(delay = typeof milliseconds === "function" ? milliseconds() : milliseconds) {
      if (delay === undefined) {
        cancel();
      } else {
        arm(delay);
      }
    },
  };
}
