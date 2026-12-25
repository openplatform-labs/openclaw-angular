import { computed, effect, signal, type Signal } from "@angular/core";

export type SettledRead<T> = {
  pending: boolean;
  /** Undefined while pending, after a failure and without a read. */
  value?: T;
  error?: unknown;
};

const IDLE = { pending: false };
const PENDING = { pending: true };

/** Follows the newest promise of an owner. Call it in an injection context. */
export function createSettledRead<T>(
  source: () => Promise<T> | null | undefined,
): Signal<SettledRead<T>> {
  const request = computed(() => source() ?? null);
  const settled = signal<{ request: Promise<T>; outcome: SettledRead<T> } | null>(null);
  effect((onCleanup) => {
    const current = request();
    if (!current) {
      return;
    }
    let active = true;
    onCleanup(() => (active = false));
    const settle = (outcome: SettledRead<T>) => {
      if (active) {
        settled.set({ request: current, outcome });
      }
    };
    current.then(
      (value) => settle({ pending: false, value }),
      (error: unknown) => settle({ pending: false, error }),
    );
  });
  return computed(() => {
    const current = request();
    const result = settled();
    return !current ? IDLE : result?.request === current ? result.outcome : PENDING;
  });
}
