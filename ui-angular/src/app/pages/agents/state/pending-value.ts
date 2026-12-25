import { computed, signal, type Signal } from "@angular/core";

export type PendingValue<T> = {
  /** The newest value shown by an open operation, otherwise the settled value. */
  readonly value: Signal<T>;
  /** Shows a value until the returned function is called. */
  show(this: void, value: T): () => void;
};

/** Optimistic value: visible while its operation runs, then replaced by the owner's own state. */
export function createPendingValue<T>(settled: () => T): PendingValue<T> {
  const shown = signal<readonly { value: T }[]>([]);
  return {
    value: computed(() => {
      const newest = shown().at(-1);
      return newest ? newest.value : settled();
    }),
    show(value) {
      const entry = { value };
      shown.update((entries) => [...entries, entry]);
      return () => shown.update((entries) => entries.filter((candidate) => candidate !== entry));
    },
  };
}
