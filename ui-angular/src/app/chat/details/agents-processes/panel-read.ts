import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type PanelRead = {
  /** A read runs. What the last one found stays on screen. */
  readonly pending: Signal<boolean>;
  /** Nothing was read yet for this session and connection. */
  readonly loading: Signal<boolean>;
  /** Why the last read failed, until the next one ends. */
  readonly error: Signal<Error | undefined>;
  /** Reads the outcome again without a new request. */
  refresh(): void;
};

/**
 * Follows the reads of a panel whose data changes in place. `read` ends when the request ended or
 * its connection did, and throws what the panel shows in place of its rows. Replaces the pending
 * and the failed state that Solid keeps for an asynchronous memo.
 */
export function createPanelRead<Scope, Receipt>(
  scope: () => Scope,
  receipt: () => Receipt,
  read: (scope: Scope, receipt: Receipt) => Promise<void> | undefined,
  options?: AdapterOptions,
): PanelRead {
  const injector = adapterInjector(createPanelRead, options);
  const revision = signal(0);
  // The data reports every change; only another scope or another request is a new read.
  const currentScope = computed(scope);
  const currentReceipt = computed(receipt);
  const request = computed(() => ({
    scope: currentScope(),
    receipt: currentReceipt(),
    revision: revision(),
  }));
  const settled = signal<{ request: ReturnType<typeof request>; error?: Error } | undefined>(
    undefined,
  );
  effect(
    () => {
      const current = request();
      const settle = (error?: Error) => {
        if (untracked(request) === current) {
          settled.set({ request: current, error });
        }
      };
      untracked(() => {
        const pending = read(current.scope, current.receipt);
        if (!pending) {
          settle();
          return;
        }
        pending.then(
          () => settle(),
          (error: unknown) => settle(error instanceof Error ? error : new Error(String(error))),
        );
      });
    },
    { injector },
  );
  const loading = computed(() => settled()?.request.scope !== request().scope);
  return {
    pending: computed(() => settled()?.request !== request()),
    loading,
    error: computed(() => (loading() ? undefined : settled()?.error)),
    refresh: () => revision.update((value) => value + 1),
  };
}
