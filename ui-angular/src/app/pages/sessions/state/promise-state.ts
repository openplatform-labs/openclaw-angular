import { signal, untracked, type Signal } from "@angular/core";

export type PromiseState<T> = {
  status: "idle" | "pending" | "ready" | "failed";
  /** The last settled value or error stays readable while a newer promise is pending. */
  value: T | null;
  error?: unknown;
};

type Observed<S> = { state: S; subscribe(listener: () => void): () => void };

/** Follows a promise held in observed state. A replaced promise can no longer publish. */
export function createPromiseState<S, T>(
  source: Observed<S>,
  read: (state: S) => Promise<T | null> | null,
): Signal<PromiseState<T>> {
  const state = signal<PromiseState<T>>({ status: "idle", value: null });
  let current: Promise<T | null> | null = null;
  const sync = () => {
    const next = read(source.state);
    if (next === current) {
      return;
    }
    current = next;
    if (!next) {
      state.set({ status: "idle", value: null });
      return;
    }
    state.update((previous) => ({ ...previous, status: "pending" }));
    next.then(
      (value) => {
        if (current === next) {
          state.set({ status: "ready", value });
        }
      },
      (error: unknown) => {
        if (current === next) {
          state.set({ status: "failed", value: null, error });
        }
      },
    );
  };
  untracked(sync);
  source.subscribe(sync);
  return state.asReadonly();
}
