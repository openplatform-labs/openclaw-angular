import {
  computed,
  DestroyRef,
  effect,
  Injectable,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { adapterInjector, type AdapterOptions } from "./owner-context";
import { startVisibleInterval } from "./visible-interval";

export type VisibleClockInterval = 1_000 | 30_000 | 60_000;

type Clock = { readers: number; stop: () => void };

/** One timer per interval, however many rows show a time. Use createVisibleTime to read it. */
@Injectable({ providedIn: "root" })
export class VisibleClockService {
  private readonly clocks = new Map<VisibleClockInterval, Clock>();
  private readonly ticks = {
    1_000: signal(0),
    30_000: signal(0),
    60_000: signal(0),
  } as const;

  revision(intervalMs: VisibleClockInterval): number {
    return this.ticks[intervalMs]();
  }

  acquire(intervalMs: VisibleClockInterval): () => void {
    let clock = this.clocks.get(intervalMs);
    if (!clock) {
      const ticks = this.ticks[intervalMs];
      clock = {
        readers: 0,
        stop: startVisibleInterval(intervalMs, () => ticks.update((value) => value + 1)),
      };
      this.clocks.set(intervalMs, clock);
    }
    const acquired = clock;
    acquired.readers += 1;
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      acquired.readers -= 1;
      if (acquired.readers === 0) {
        acquired.stop();
        this.clocks.delete(intervalMs);
      }
    };
  }
}

/**
 * Current time, advanced by a shared clock that stops while the document is hidden. Pass
 * `active` when the value is only sometimes shown: Angular cannot tell that a signal lost its
 * last reader, so without it the clock runs until the owner is destroyed.
 */
export function createVisibleTime(
  intervalMs: VisibleClockInterval,
  options?: AdapterOptions & { active?: () => boolean },
): Signal<number> {
  const injector = adapterInjector(createVisibleTime, options);
  const clock = injector.get(VisibleClockService);
  const active = options?.active ? computed(options.active) : undefined;
  if (active) {
    effect(
      (onCleanup) => {
        if (active()) {
          onCleanup(untracked(() => clock.acquire(intervalMs)));
        }
      },
      { injector },
    );
  } else {
    injector.get(DestroyRef).onDestroy(clock.acquire(intervalMs));
  }
  return computed(() => {
    if (!active || active()) {
      clock.revision(intervalMs);
    }
    return Date.now();
  });
}
