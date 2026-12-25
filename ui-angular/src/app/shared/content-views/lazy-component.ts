import { signal, type Signal, type Type } from "@angular/core";
import { isStaleChunkImportError } from "@ui/app/stale-chunk-reload.ts";

export type LazyComponentFailure = { readonly error: unknown; readonly stale: boolean };

export type LazyComponent<T> = {
  readonly component: Signal<Type<T> | undefined>;
  readonly failure: Signal<LazyComponentFailure | undefined>;
  /** Starts loading on the first call, and again after a failure. */
  load(this: void): void;
};

/** A component whose code arrives when it is needed, and that can be asked for again. */
export function lazyComponent<T>(load: () => Promise<Type<T>>): LazyComponent<T> {
  const component = signal<Type<T> | undefined>(undefined);
  const failure = signal<LazyComponentFailure | undefined>(undefined);
  let pending = false;
  return {
    component: component.asReadonly(),
    failure: failure.asReadonly(),
    load: () => {
      if (pending) {
        return;
      }
      pending = true;
      failure.set(undefined);
      load().then(
        (loaded) => component.set(loaded),
        (error: unknown) => {
          pending = false;
          failure.set({ error, stale: isStaleChunkImportError(error) });
        },
      );
    },
  };
}
