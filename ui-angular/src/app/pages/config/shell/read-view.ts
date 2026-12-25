import { computed, type Signal } from "@angular/core";
import { createSettledRead } from "../../agents/state/settled-read";

export type ReadView<T> = {
  readonly pending: boolean;
  /** Null while pending, after a failure and without a read. */
  readonly value: T | null;
  readonly error: unknown;
};

const isPromise = <T>(value: T | Promise<T> | null | undefined): value is Promise<T> =>
  value instanceof Promise;

/** Follows an owner that holds either a value or the promise of one. Needs an injection context. */
export function createReadView<S, T>(
  source: () => S | Promise<S> | null | undefined,
  map: (value: S) => T,
): Signal<ReadView<T>> {
  const settled = createSettledRead(() => {
    const read = source();
    return isPromise(read) ? read : null;
  });
  return computed(() => {
    const read = source();
    if (!isPromise(read)) {
      return { pending: false, value: read == null ? null : map(read), error: undefined };
    }
    const { pending, value, error } = settled();
    return { pending, value: value === undefined ? null : map(value), error };
  });
}
