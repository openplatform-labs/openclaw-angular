import { afterRenderEffect, computed, type Signal, signal } from "@angular/core";

/**
 * Renders a long list step by step, so that the page can answer in between. Each step waits until
 * the one before it is on the screen. Create it in an injection context.
 */
export function progressiveList<T>(
  source: () => readonly T[],
  options: { initial: number; batch: number; enabled: () => boolean },
): { readonly items: Signal<readonly T[]>; readonly pending: Signal<boolean> } {
  const limit = signal(options.initial);
  const pending = computed(() => options.enabled() && limit() < source().length);
  let batch = options.batch;

  afterRenderEffect({
    read: (onCleanup) => {
      const shown = limit();
      if (shown === Infinity) return;
      if (!pending()) {
        limit.set(Infinity);
        return;
      }
      const length = source().length;
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      onCleanup(() => {
        stopped = true;
        clearTimeout(timer);
      });
      // Safari has no scheduler.yield().
      const { scheduler } = globalThis as { scheduler?: { yield?: () => Promise<void> } };
      const turn =
        scheduler?.yield?.() ??
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 0);
        });
      void turn.then(() => {
        if (stopped) return;
        const next = shown + batch;
        batch *= 2;
        limit.set(next >= length ? Infinity : next);
      });
    },
  });

  return {
    items: computed(() =>
      options.enabled() && limit() < source().length ? source().slice(0, limit()) : source(),
    ),
    pending,
  };
}
