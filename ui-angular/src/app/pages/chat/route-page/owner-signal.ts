import { computed, effect, signal, untracked, type Signal } from "@angular/core";

/**
 * The store that `read` returns, notifying for its own changes as well. For stores that come and
 * go; storeSignal follows one that stays. Call it in an injection context.
 */
export function ownerSignal<S extends { subscribe(listener: () => void): () => unknown }>(
  read: () => S | undefined,
): Signal<S | undefined> {
  const owner = computed(read);
  const revision = signal(0);
  const changed = () => untracked(() => revision.update((count) => count + 1));
  effect((onCleanup) => {
    const current = owner();
    if (current) {
      const stop = untracked(() => current.subscribe(changed));
      onCleanup(() => {
        stop();
      });
      // It may have changed since it was read.
      changed();
    }
  });
  return computed(
    () => {
      revision();
      return owner();
    },
    // The store changes in place.
    { equal: () => false },
  );
}
