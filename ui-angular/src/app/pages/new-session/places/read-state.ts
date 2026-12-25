import { computed, effect, signal, untracked, type Signal } from "@angular/core";

export type ReadState<T> =
  | { readonly kind: "idle" }
  | { readonly kind: "pending" }
  | { readonly kind: "done"; readonly value: T }
  | { readonly kind: "failed"; readonly error: unknown };

const IDLE: ReadState<never> = { kind: "idle" };
const PENDING: ReadState<never> = { kind: "pending" };

/**
 * The state of the promise that `read` returns now. The draft owners of ui/src publish their
 * running reads as promises. Call it in an injection context.
 */
export function createReadState<T>(
  read: () => Promise<T> | null | undefined,
): Signal<ReadState<T>> {
  const promise = computed(read);
  const settled = signal<
    { readonly promise: Promise<T>; readonly state: ReadState<T> } | undefined
  >(undefined);
  effect(() => {
    const current = promise();
    const settle = (state: ReadState<T>) => {
      if (untracked(promise) === current && current) {
        settled.set({ promise: current, state });
      }
    };
    current?.then(
      (value) => settle({ kind: "done", value }),
      (error: unknown) => settle({ kind: "failed", error }),
    );
  });
  return computed(() => {
    const current = promise();
    if (!current) {
      return IDLE;
    }
    const last = settled();
    return last?.promise === current ? last.state : PENDING;
  });
}
