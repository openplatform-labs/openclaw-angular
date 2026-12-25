import { computed, DestroyRef, effect, untracked } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "./owner-context";
import { isDocumentVisible, startVisibleInterval } from "./visible-interval";

export type VisiblePoll = {
  /** False when already started, or when the owner is destroyed. */
  start(this: void): boolean;
  stop(this: void): void;
};

/**
 * Polls while the document is visible and catches up once when it is shown again. Drive it with
 * start()/stop(), or with `enabled`; `immediate` also ticks when `enabled` turns on.
 */
export function createVisiblePoll(
  intervalMs: number,
  tick: () => void,
  options?: AdapterOptions & { enabled?: () => boolean; immediate?: boolean },
): VisiblePoll {
  const injector = adapterInjector(createVisiblePoll, options);
  let release: (() => void) | undefined;
  let destroyed = false;
  const stop = () => {
    release?.();
    release = undefined;
  };
  const start = () => {
    if (release || destroyed) {
      return false;
    }
    release = startVisibleInterval(intervalMs, tick);
    return true;
  };
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    stop();
  });
  if (options?.enabled) {
    const enabled = computed(options.enabled);
    effect(
      () => {
        if (!enabled()) {
          stop();
        } else if (start() && options.immediate && isDocumentVisible()) {
          untracked(tick);
        }
      },
      { injector },
    );
  }
  return { start, stop };
}
