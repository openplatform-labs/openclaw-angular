import {
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  linkedSignal,
  untracked,
  type Signal,
} from "@angular/core";
import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import type { LoginConnectionState } from "../root/login-connection";

/** Reloads the page once the gateway serves it. False when it did not, or was no longer wanted. */
export const RELOAD_WHEN_REACHABLE = new InjectionToken<
  (canReload: () => boolean) => Promise<boolean>
>("RELOAD_WHEN_REACHABLE", {
  factory: () => (canReload) => retryStaleChunkReloadWhenReachable({ canReload }),
});

export type LoginRefresh = {
  readonly status: Signal<"idle" | "running" | "failed">;
  run(): Promise<void>;
  /** The person did something else. The page must not reload underneath it. */
  cancel(): void;
};

/** The "Refresh page" action. It belongs to one failure: when that changes, the attempt ends. */
export function createLoginRefresh(options: {
  state: () => LoginConnectionState;
  resourceBasePath: () => string;
  offered: () => boolean;
}): LoginRefresh {
  const reload = inject(RELOAD_WHEN_REACHABLE);
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  // Every change makes a new array, also one back to the values of before.
  const failure = computed(
    () => {
      const state = options.state();
      return [
        state.lastError,
        state.lastErrorCode,
        state.lastErrorAuthReason,
        state.gatewayUrl,
        state.secret,
        state.connected,
        state.reconnectPending,
        options.resourceBasePath(),
      ] as const;
    },
    { equal: (previous, next) => previous.every((value, index) => value === next[index]) },
  );
  const status = linkedSignal<unknown, "idle" | "running" | "failed">({
    source: failure,
    computation: () => "idle",
  });
  let attempt: { readonly failure: unknown } | undefined;
  const owns = (candidate: typeof attempt) =>
    candidate !== undefined &&
    candidate === attempt &&
    candidate.failure === untracked(failure) &&
    element.isConnected;

  // Reads it between two changes, so that a failure which goes and comes back is a new one.
  effect(() => void failure());
  inject(DestroyRef).onDestroy(() => {
    attempt = undefined;
  });

  return {
    status: status.asReadonly(),
    cancel: () => {
      attempt = undefined;
      status.set("idle");
    },
    run: async () => {
      const { connected, reconnectPending } = untracked(options.state);
      if (
        owns(attempt) ||
        connected ||
        reconnectPending ||
        !untracked(options.offered) ||
        !element.isConnected ||
        !canReloadControlUiDocument(true)
      ) {
        return;
      }
      const current = (attempt = { failure: untracked(failure) });
      status.set("running");
      const reloaded = await reload(() => owns(current)).catch(() => false);
      if (owns(current)) {
        attempt = undefined;
        status.set(reloaded ? "idle" : "failed");
      }
    },
  };
}
