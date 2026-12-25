import { signal, untracked } from "@angular/core";

export type DraftStoreSetter<T> = (update: (draft: T) => void) => void;

function copyOf(value: unknown): unknown {
  if (Array.isArray(value)) {
    return [...value];
  }
  return isRecord(value) ? { ...value } : value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype
  );
}

function sameContents(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length && left.every((item, index) => Object.is(item, right[index]))
    );
  }
  if (!isRecord(left) || !isRecord(right)) {
    return false;
  }
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => Object.hasOwn(right, key) && Object.is(left[key], right[key]))
  );
}

/**
 * Signal version of the Solid store that the composer menus of ui/src are written against: a view
 * that tracks its readers, and a setter whose callback changes a draft in place. The callback may
 * call the setter again. Readers see one change, after the outermost callback.
 *
 * An array or object that was changed in place is replaced by a copy, so that a `computed` which
 * returns it notices the change. Only the first level of the state's values is compared.
 */
export function createDraftStore<T extends object>(
  initial: T,
): readonly [state: T, setState: DraftStoreSetter<T>] {
  const draft = { ...initial };
  const revision = signal(0);
  const view = { ...initial };
  const keys = Object.keys(initial).filter(
    (key): key is Extract<keyof T, string> => key in initial,
  );
  for (const key of keys) {
    Object.defineProperty(view, key, {
      enumerable: true,
      get: () => {
        revision();
        return draft[key];
      },
    });
  }

  let before: Map<keyof T, { value: unknown; contents: unknown }> | undefined;
  const commit = (previous: NonNullable<typeof before>) => {
    let changed = false;
    for (const [key, { value, contents }] of previous) {
      const next = draft[key];
      if (!Object.is(value, next)) {
        changed = true;
      } else if (!sameContents(contents, next)) {
        changed = true;
        Object.assign(draft, { [key]: copyOf(next) });
      }
    }
    if (changed) {
      revision.update((count) => count + 1);
    }
  };

  const setState: DraftStoreSetter<T> = (update) =>
    untracked(() => {
      if (before) {
        update(draft);
        return;
      }
      const previous = new Map(
        keys.map((key) => [key, { value: draft[key], contents: copyOf(draft[key]) }] as const),
      );
      before = previous;
      try {
        update(draft);
      } finally {
        before = undefined;
        commit(previous);
      }
    });

  return [view, setState];
}
