import { computed, untracked, type Signal } from "@angular/core";

/**
 * Substitute for ui/src/lib/reactive/parked-projection.ts. While not presented, the last value
 * is kept and `read` is not tracked, so hidden panes do not recompute.
 */
export function createParkedProjection<T>(
  read: () => T,
  presented: () => boolean,
  prepare?: () => unknown,
): Signal<T> {
  let previous: { value: T; preparation: unknown } | undefined;
  const entry = computed(() => {
    const preparation = prepare?.();
    if (presented()) {
      return (previous = { value: read(), preparation });
    }
    return previous && Object.is(previous.preparation, preparation)
      ? previous
      : (previous = { value: untracked(read), preparation });
  });
  return computed(() => entry().value);
}
