import { effect, signal, type Signal, untracked } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { SessionRowObservation } from "@ui/lib/sessions/session-capability.ts";

export type SessionRuntimeScope = {
  readonly sessionKey: string;
  readonly agentId: string | undefined;
  /** The widget is on screen, and the gateway can be asked. */
  readonly active: boolean;
  readonly client: object | null | undefined;
  readonly connectionRevision: number | undefined;
};

export type SessionRuntime = {
  readonly row: GatewaySessionRow | undefined;
  readonly reading: boolean;
  readonly unavailable: boolean;
};

const UNKNOWN: SessionRuntime = { row: undefined, reading: false, unavailable: false };

/**
 * Follows the row of one session, and asks the gateway for it when nothing is known or the known
 * row is out of date. Port of the `runtime` memo in ui/src/lib/board/widgets/session-progress.tsx.
 */
export function createSessionRuntime(
  context: ApplicationContext | undefined,
  scope: Signal<SessionRuntimeScope>,
  isShown: () => boolean,
): { readonly state: Signal<SessionRuntime>; retry(): void } {
  const state = signal(UNKNOWN);
  let retry = () => {};

  effect((onCleanup) => {
    const { active, agentId, sessionKey } = scope();
    untracked(() => state.set(UNKNOWN));
    if (!context || !active || !agentId) {
      return;
    }
    const { sessions } = context;
    const target = { key: sessionKey, agentId };
    let observation: SessionRowObservation | undefined;
    let alive = true;
    let reading = false;
    let unavailable = false;

    const publish = () =>
      state.set({ row: observation?.row ?? undefined, reading, unavailable });
    const isCurrent = (observed: SessionRowObservation | undefined) =>
      alive && isShown() && observation === observed && observed?.isCurrent() === true;

    const refresh = async () => {
      const observed = observation;
      if (reading || !observed || !isCurrent(observed)) {
        return;
      }
      reading = true;
      publish();
      const reconcile = observed.captureReconcile();
      try {
        const result = await sessions.describe(target);
        if (isCurrent(observed) && reconcile(result.session ?? undefined).status === "current") {
          unavailable = false;
        }
      } catch {
        if (isCurrent(observed)) {
          unavailable = true;
        }
      } finally {
        if (observation === observed) {
          reading = false;
          if (isCurrent(observed)) {
            publish();
          }
        }
      }
    };
    const bind = () => {
      observation?.dispose();
      observation = undefined;
      reading = false;
      unavailable = false;
      observation = sessions.observeRow(
        target,
        () => {
          if (!alive || !isShown()) {
            return;
          }
          unavailable = false;
          if (observation?.isCurrent() === false) {
            bind();
          }
          publish();
        },
        { onInvalidate: () => void refresh() },
      );
      void refresh();
    };

    untracked(() => {
      retry = () => void refresh();
      bind();
      publish();
    });
    onCleanup(() => {
      alive = false;
      retry = () => {};
      observation?.dispose();
    });
  });

  return { state: state.asReadonly(), retry: () => retry() };
}
