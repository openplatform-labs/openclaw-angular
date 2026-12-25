import {
  assertInInjectionContext,
  DestroyRef,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";

export type StoreSource = { subscribe(listener: () => void): () => unknown };

export type StoreSignalOptions<T> = {
  /**
   * Defaults to notifying on every publication, because several ui/src stores mutate their
   * state object in place. Pass Object.is for stores that publish a new object each time.
   */
  equal?: (previous: T, next: T) => boolean;
  destroyRef?: DestroyRef;
};

/** Mirrors a subscribe-style store in a signal until the owning context is destroyed. */
export function storeSignal<T>(
  source: StoreSource,
  read: () => T,
  options: StoreSignalOptions<T> = {},
): Signal<T> {
  if (!options.destroyRef) {
    assertInInjectionContext(storeSignal);
  }
  const destroyRef = options.destroyRef ?? inject(DestroyRef);
  const readSnapshot = () => untracked(read);
  const state = signal(readSnapshot(), { equal: options.equal ?? (() => false) });
  const stop = untracked(() => source.subscribe(() => state.set(readSnapshot())));
  // The store may have published between the first read and the subscription.
  state.set(readSnapshot());
  destroyRef.onDestroy(() => {
    stop();
  });
  return state.asReadonly();
}
