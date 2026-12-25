import { computed, effect, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "./owner-context";

export type SubscribableOwner = { subscribe(notify: () => void): () => unknown };

/**
 * Follows an owner that can be replaced (per agent, session or connection). Reads always come
 * from the current owner, and a retired owner can no longer publish. For an owner that never
 * changes use storeSignal.
 *
 * Owners in ui/src mutate in place, so every publication notifies. Pass `equal` only when
 * `read` returns immutable values.
 */
export function ownerSignal<S, T>(
  source: () => S,
  contract: {
    read: (source: S) => T;
    subscribe: (source: S, notify: () => void) => (() => unknown) | undefined;
    equal?: (previous: T, next: T) => boolean;
  },
  options?: AdapterOptions,
): Signal<T> {
  const injector = adapterInjector(ownerSignal, options);
  const current = computed(source);
  const revision = signal(0);
  effect(
    (onCleanup) => {
      const owner = current();
      const bump = () => revision.update((value) => value + 1);
      const stop = untracked(() => contract.subscribe(owner, bump));
      onCleanup(() => stop?.());
      // Covers a publication between the first read and this subscription.
      untracked(bump);
    },
    { injector },
  );
  return computed(
    () => {
      revision();
      const owner = current();
      return untracked(() => contract.read(owner));
    },
    { equal: contract.equal ?? (() => false) },
  );
}

/** ownerSignal for owners with their own subscribe(). Absent owners read as undefined. */
export function subscribableSignal<S extends SubscribableOwner, T>(
  source: () => S | null | undefined,
  read: (source: S) => T,
  options?: AdapterOptions & { equal?: (previous: T | undefined, next: T | undefined) => boolean },
): Signal<T | undefined> {
  return ownerSignal<S | null | undefined, T | undefined>(
    source,
    {
      read: (owner) => (owner ? read(owner) : undefined),
      subscribe: (owner, notify) => owner?.subscribe(notify),
      equal: options?.equal,
    },
    options,
  );
}

/** Holds the last presented value, and drops the dependencies of `read`, while hidden. */
export function parkedSignal<T>(read: () => T, presented: () => boolean): Signal<T> {
  return linkedSignal<{ value: T } | null, T>({
    source: () => (presented() ? { value: read() } : null),
    computation: (live, previous) =>
      live ? live.value : previous ? previous.value : untracked(read),
  }).asReadonly();
}
