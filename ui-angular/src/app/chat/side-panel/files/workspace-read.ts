import { computed, effect, linkedSignal, signal, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

/** True while `result` is not settled. A replaced result can no longer end the newer one. */
export function pendingSignal(
  result: () => Promise<unknown> | undefined,
  options?: AdapterOptions,
): Signal<{ readonly pending: boolean; readonly failure: unknown }> {
  const injector = adapterInjector(pendingSignal, options);
  const current = computed(result);
  const settled = signal<{ result: Promise<unknown>; failure: unknown } | null>(null);
  effect(
    (onCleanup) => {
      const read = current();
      if (!read) {
        return;
      }
      let isCurrent = true;
      onCleanup(() => {
        isCurrent = false;
      });
      const settle = (failure: unknown) => {
        if (isCurrent) {
          settled.set({ result: read, failure });
        }
      };
      read.then(() => settle(undefined), settle);
    },
    { injector },
  );
  return computed(
    () => {
      const read = current();
      const last = settled();
      const isSettled = read === undefined || last?.result === read;
      return { pending: !isSettled, failure: read && isSettled ? last?.failure : undefined };
    },
    { equal: sameScope },
  );
}

export type WorkspaceRead = {
  /** The shown location is new and not read yet. Show a placeholder instead of the old files. */
  readonly loading: boolean;
  /** A read runs behind files that stay visible. */
  readonly refreshing: boolean;
  readonly error: string | null;
};

/** The read of the shown folder or search. */
export function createWorkspaceRead(
  workspace: () => SessionWorkspaceProps,
  options?: AdapterOptions,
): Signal<WorkspaceRead> {
  const injector = adapterInjector(createWorkspaceRead, options);
  const read = pendingSignal(() => workspace().readResult, { injector });
  const scope = computed(
    () => {
      const { readState, sessionKey, connectionEpoch, browserPath, browserSearch } = workspace();
      return { readState, sessionKey, connectionEpoch, browserPath, browserSearch };
    },
    { equal: sameScope },
  );
  const loading = linkedSignal<{ scope: object; pending: boolean }, boolean>({
    source: () => ({ scope: scope(), pending: read().pending }),
    computation: (next, previous) =>
      next.pending && (!previous || previous.source.scope !== next.scope || previous.value),
  });
  // A computed that nobody reads between two steps would see them as one.
  effect(() => void loading(), { injector });
  return computed(
    () => {
      const { pending, failure } = read();
      if (pending) {
        return { loading: loading(), refreshing: !loading(), error: null };
      }
      const { readState, error: shown } = workspace();
      const message = readState ? (readState.error ?? readState.artifacts?.error ?? null) : shown;
      const error = message ? new Error(message) : failure;
      return {
        loading: false,
        refreshing: false,
        error: error === undefined ? null : formatUiError(error),
      };
    },
    { equal: sameScope },
  );
}
