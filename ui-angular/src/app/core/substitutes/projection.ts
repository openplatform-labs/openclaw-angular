import { signal, untracked } from "@angular/core";
import { getActiveConsumer } from "@angular/core/primitives/signals";
import type { SourceProjection } from "@ui/lib/reactive/projection.ts";
import { currentDestroyRef } from "../state/current-destroy-ref";

type Dispose = () => void;

type SourceContract<S, T> = {
  read(source: S): T;
  subscribe(source: S, notify: () => void): Dispose;
  equality: "revision" | ((previous: T, next: T) => boolean);
};

/**
 * Angular-signal version of ui/src/lib/reactive/projection.ts with the same exports, so the
 * modules above it (i18n, error formatting, capabilities) run unchanged. Reading a projection
 * in a template, computed or effect tracks it.
 *
 * Angular does not report when a signal loses its last observer. A tracked read therefore
 * keeps the source connected until dispose(), or until the injection context that created
 * the projection is destroyed.
 */
export function projectSource<S, T>(
  initialSource: S,
  contract: SourceContract<S, T>,
): SourceProjection<S, T> {
  let source = initialSource;
  const readSnapshot = () => untracked(() => contract.read(source));
  let value = readSnapshot();
  let lastRead = value;
  let disposed = false;
  let observed = false;
  let connected = false;
  let disconnect: Dispose | undefined;
  const listeners = new Set<() => void>();
  const revision = signal(0);

  const release = () => {
    connected = false;
    const cleanup = disconnect;
    disconnect = undefined;
    cleanup?.();
  };
  const publish = () => {
    untracked(() => revision.update((previous) => previous + 1));
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        listener();
      }
    }
  };
  const connect = () => {
    if (connected || disposed) {
      return;
    }
    connected = true;
    disconnect = untracked(() =>
      contract.subscribe(source, () => {
        const next = readSnapshot();
        const changed = contract.equality === "revision" || !contract.equality(value, next);
        value = next;
        lastRead = next;
        if (changed) {
          publish();
        }
      }),
    );
    value = readSnapshot();
    lastRead = value;
  };
  const observe = () => {
    const current = revision();
    if (!disposed && getActiveConsumer()) {
      observed = true;
      connect();
    }
    return current;
  };
  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    listeners.clear();
    release();
  };
  currentDestroyRef()?.onDestroy(dispose);

  return {
    read() {
      observe();
      if (!disposed) {
        lastRead = readSnapshot();
      }
      return lastRead;
    },
    revision: observe,
    subscribe(listener) {
      if (disposed) {
        return () => {};
      }
      const entry = () => listener();
      listeners.add(entry);
      connect();
      return () => {
        listeners.delete(entry);
        if (!observed && listeners.size === 0) {
          release();
        }
      };
    },
    replaceSource(next) {
      if (disposed || Object.is(source, next)) {
        return;
      }
      release();
      source = next;
      value = readSnapshot();
      lastRead = value;
      if (observed || listeners.size > 0) {
        connect();
      }
      publish();
    },
    dispose,
  };
}

export function projectOwner<S extends { subscribe(notify: () => void): Dispose }, T>(
  source: S,
  read: (source: S) => T,
  equality: SourceContract<S, T>["equality"] = "revision",
): SourceProjection<S, T> {
  return projectSource(source, {
    read,
    subscribe: (owner, notify) => owner.subscribe(notify),
    equality,
  });
}

export function projectMutableSource<S, T>(source: S, read: (source: S) => T) {
  let notify = () => {};
  return {
    ...projectSource(source, {
      read,
      subscribe: (_source, listener) => {
        notify = listener;
        return () => {
          notify = () => {};
        };
      },
      equality: "revision",
    }),
    publish: () => notify(),
  };
}
