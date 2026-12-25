import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type { SystemChangesListResult } from "@openclaw/gateway-protocol";
import type { ApplicationContext } from "@ui/app/context.ts";
import { canCallGatewayMethod, canPresentGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import type { HistorySnapshot } from "../views/custodian-history";

const METHOD = "openclaw.changes.list";
const EMPTY: HistorySnapshot = { entries: [], nextCursor: null, error: null, loaded: false };

/**
 * The recent changes of the configuration, from the gateway that is connected. Another connection
 * starts empty and closed, and an answer of the previous one is dropped. Call it in an injection
 * context.
 */
export function createCustodianHistory(context: Pick<ApplicationContext, "gateway">) {
  const gateway = ownerSignal(() => context.gateway, {
    read: (source) => source.snapshot,
    subscribe: (source, notify) => source.subscribe(notify),
  });
  const available = computed(() => canPresentGatewayMethod(gateway(), METHOD, "operator.admin"));
  const client = computed(() => (available() ? gateway().client : null));
  const canLoad = computed(() => available() && gateway().phase === "connected");

  const open = signal(false);
  const snapshot = signal(EMPTY);
  const loading = signal<"reset" | "more" | null>(null);
  /** Changes with the connection, so that a late answer finds itself outdated. */
  let owner = {};
  const retire = () => {
    owner = {};
  };
  effect(() => {
    client();
    untracked(() => {
      retire();
      open.set(false);
      snapshot.set(EMPTY);
      loading.set(null);
    });
  });
  inject(DestroyRef).onDestroy(retire);

  async function load(reset: boolean): Promise<void> {
    const source = context.gateway.snapshot;
    const requester = untracked(client);
    const before = untracked(snapshot);
    const cursor = reset ? undefined : (before.nextCursor ?? undefined);
    if (
      !requester ||
      source.client !== requester ||
      !canCallGatewayMethod(source, METHOD, "operator.admin") ||
      untracked(loading) !== null ||
      (!reset && !cursor)
    ) {
      return;
    }
    const current = owner;
    loading.set(reset ? "reset" : "more");
    const result = await requester
      .request<SystemChangesListResult>(METHOD, {
        limit: 50,
        ...(cursor ? { beforeCursor: cursor } : {}),
      })
      .catch(() => null);
    if (current !== owner || context.gateway.snapshot.client !== requester) {
      return;
    }
    loading.set(null);
    snapshot.set(
      result
        ? {
            entries: reset ? result.entries : [...before.entries, ...result.entries],
            nextCursor: result.nextCursor ?? null,
            loaded: true,
            error: null,
          }
        : { ...before, loaded: true, error: t("custodian.history.requestFailed") },
    );
  }

  return {
    /** The gateway offers it to this operator. */
    available,
    canLoad,
    open: open.asReadonly(),
    snapshot: snapshot.asReadonly(),
    loading: loading.asReadonly(),
    load,
    toggle(): void {
      const next = !untracked(open);
      open.set(next);
      if (next) {
        void load(true);
      }
    },
  };
}
