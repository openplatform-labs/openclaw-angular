import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

export type ScopedRead<T> =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly value: T; readonly refreshing: boolean }
  | { readonly status: "failed"; readonly error: unknown };

type Held<S, T> = { scope: S; read: ScopedRead<T> };

/**
 * Reads the content of one owner. A new scope drops the content at once. A new request in the same
 * scope (a renewed ticket) keeps ready content until the next result, but not a failure. Replaced
 * reads are aborted and cannot publish. Without a request there is nothing to read yet.
 */
export function createScopedRead<S, R, T>(
  source: {
    scope: () => S;
    request: () => R | null;
    read: (request: R, scope: S, signal: AbortSignal) => Promise<T>;
    /** Equal content keeps the value of the previous read. */
    equal?: (previous: T, next: T) => boolean;
  },
  options?: AdapterOptions,
): Signal<ScopedRead<T>> {
  const injector = adapterInjector(createScopedRead, options);
  const scope = computed(source.scope, { equal: sameScope });
  const request = computed(source.request);
  const held = signal<Held<S, T> | null>(null);

  effect(
    (onCleanup) => {
      const currentScope = scope();
      const currentRequest = request();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const previous = untracked(held);
      const kept =
        previous?.scope === currentScope && previous.read.status === "ready" ? previous.read : null;
      if (currentRequest === null) {
        held.set({ scope: currentScope, read: kept ?? { status: "loading" } });
        return;
      }
      held.set({
        scope: currentScope,
        read: kept ? { ...kept, refreshing: true } : { status: "loading" },
      });
      const isCurrent = () =>
        !controller.signal.aborted &&
        untracked(scope) === currentScope &&
        Object.is(untracked(request), currentRequest);
      void untracked(() => source.read(currentRequest, currentScope, controller.signal)).then(
        (value) => {
          if (isCurrent()) {
            const unchanged = kept !== null && source.equal?.(kept.value, value) === true;
            held.set({
              scope: currentScope,
              read: { status: "ready", value: unchanged ? kept.value : value, refreshing: false },
            });
          }
        },
        (error: unknown) => {
          if (isCurrent()) {
            held.set({ scope: currentScope, read: { status: "failed", error } });
          }
        },
      );
    },
    { injector },
  );

  return computed(() => {
    const current = held();
    return current !== null && current.scope === scope() ? current.read : { status: "loading" };
  });
}
