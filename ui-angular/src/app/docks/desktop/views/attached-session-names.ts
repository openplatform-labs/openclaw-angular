import { computed, inject, type Signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";

/**
 * The names of the sessions that use a machine, by the id of their run. Only from the complete list
 * of the Gateway that the panel is connected to, otherwise undefined.
 */
export function createAttachedSessionNames(
  client: Signal<GatewayBrowserClient | null>,
): (sessionId: string) => string | undefined {
  const { sessions } = inject(APPLICATION_CONTEXT);
  const roster = storeSignal(sessions, () => sessions);
  const names = computed(() => {
    const list = roster();
    const gateway = client();
    const current =
      gateway &&
      list.canonicalListReady &&
      !list.state.resultCached &&
      list.captureConnectionScope()?.client === gateway;
    return new Map(
      (current ? (list.state.result?.sessions ?? []) : []).flatMap((row) =>
        row.sessionId ? [[row.sessionId, resolveSessionDisplayName(row.key, row)]] : [],
      ),
    );
  });
  return (sessionId) => names().get(sessionId);
}
