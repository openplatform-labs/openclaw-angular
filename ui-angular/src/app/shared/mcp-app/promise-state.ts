import { computed, effect, signal, type Signal } from "@angular/core";

export type PromiseState<T> =
  | { readonly status: "pending" }
  | { readonly status: "ready"; readonly value: T }
  | { readonly status: "error"; readonly error: unknown };

const PENDING = { status: "pending" } as const;

/** What became of the promise that `source` returns now. Undefined while there is none. */
export function promiseState<T>(
  source: () => Promise<T> | undefined,
): Signal<PromiseState<T> | undefined> {
  const current = computed(source);
  const settled = signal<{ promise: Promise<T>; state: PromiseState<T> } | undefined>(undefined);
  effect((onCleanup) => {
    const promise = current();
    let active = true;
    onCleanup(() => (active = false));
    const settle = (state: PromiseState<T>) => {
      if (promise && active) {
        settled.set({ promise, state });
      }
    };
    promise?.then(
      (value) => settle({ status: "ready", value }),
      (error: unknown) => settle({ status: "error", error }),
    );
  });
  return computed(() => {
    const promise = current();
    const last = settled();
    return promise && (last?.promise === promise ? last.state : PENDING);
  });
}
