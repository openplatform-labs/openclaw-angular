import { computed, effect, signal, type Signal } from "@angular/core";

export type RequestState =
  | { readonly status: "idle" | "pending" | "done" }
  | { readonly status: "failed"; readonly error: unknown };

type Request = { readonly promise: Promise<unknown> };

/** Follows the promise of the current request. A request that was replaced can no longer say anything. */
export function injectRequestState(request: () => Request | undefined): Signal<RequestState> {
  const settled = signal<{ request: Request; state: RequestState } | undefined>(undefined);
  const current = computed(request);
  effect((onCleanup) => {
    const source = current();
    if (!source) {
      return;
    }
    let active = true;
    onCleanup(() => (active = false));
    const settle = (state: RequestState) => {
      if (active) {
        settled.set({ request: source, state });
      }
    };
    source.promise.then(
      () => settle({ status: "done" }),
      (error: unknown) => settle({ status: "failed", error }),
    );
  });
  return computed(() => {
    const source = current();
    const last = settled();
    if (!source) {
      return { status: "idle" };
    }
    return last?.request === source ? last.state : { status: "pending" };
  });
}
