import { signal } from "@angular/core";

export type CompletionState = { readonly pending: boolean; readonly error: unknown };

const IDLE: CompletionState = { pending: false, error: null };

/** Follows the newest promise given to `track`. Results of earlier ones are ignored. */
export function createCompletion() {
  const state = signal<CompletionState>(IDLE);
  let current: Promise<unknown> | null = null;
  return {
    state: state.asReadonly(),
    track(this: void, promise: Promise<unknown> | null): void {
      current = promise;
      if (!promise) {
        state.set(IDLE);
        return;
      }
      state.set({ pending: true, error: null });
      const settle = (error: unknown) => {
        if (current === promise) {
          state.set({ pending: false, error });
        }
      };
      void promise.then(() => settle(null), settle);
    },
  };
}
