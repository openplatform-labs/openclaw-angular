import { computed, effect, untracked, type Signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerChatDetailsEnglish } from "@ui/i18n/locales/en-chat-details.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sessionContextReportsForGateway } from "@ui/lib/session-context-report.ts";
import { showToast } from "@ui/lib/toast.ts";
import { ownerSignal } from "../../../core/adapters/owner-signal";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatDetailsEnglish);

export const CONTEXT_LABELS = {
  messages: "chat.sessionDetails.contextMessages",
  files: "chat.sessionDetails.contextFiles",
  tools: "chat.sessionDetails.contextTools",
  skills: "chat.sessionDetails.contextSkills",
  system: "chat.sessionDetails.contextSystem",
} as const;

export type ContextReportTarget = {
  readonly gateway: ApplicationGateway;
  readonly session: GatewaySessionRow;
  readonly agentId?: string;
  readonly used: number;
};

type Reports = ReturnType<typeof sessionContextReportsForGateway>;
export type ContextReportSnapshot = ReturnType<Reports["get"]>;

export interface ContextReport {
  /** Null without a session. */
  readonly snapshot: Signal<ContextReportSnapshot | null>;
  /** Asks again. A failure is reported once, and only while the report is on screen. */
  refresh(): Promise<void>;
}

/**
 * What fills the context of a session. The Gateway is asked while somebody looks, and again after
 * the token count moved, after a reconnect and after a failure that can pass. An answer for
 * another incarnation, model or connection does not count.
 *
 * Port of ui/src/pages/chat/components/chat-context-report.tsx. Create it in an injection context.
 */
export function createContextReport(options: {
  readonly target: Signal<ContextReportTarget | null>;
  readonly presented: Signal<boolean>;
}): ContextReport {
  const { target, presented } = options;
  const gateway = computed(() => target()?.gateway ?? null);
  const reports = computed(() => {
    const current = gateway();
    return current && sessionContextReportsForGateway(current);
  });
  const used = computed(() => target()?.used ?? 0);
  type Identity = Omit<Parameters<Reports["get"]>[0], "used">;
  const identity = computed(
    (): Identity | null => {
      const current = target();
      return (
        current && {
          sessionKey: current.session.key,
          agentId: current.agentId,
          sessionId: current.session.sessionId,
          model: current.session.activeModel || current.session.model,
          provider: current.session.modelProvider,
        }
      );
    },
    { equal: (left, right) => JSON.stringify(left) === JSON.stringify(right) },
  );
  const read = ownerSignal(() => ({ reports: reports(), identity: identity(), used: used() }), {
    read: (source) =>
      source.reports && source.identity
        ? source.reports.get({ ...source.identity, used: source.used })
        : null,
    subscribe: (source, notify) => source.reports?.subscribe(notify),
  });

  // One owner for each session, so that a report survives while its token count moves.
  const watch = computed(() => {
    const store = reports();
    const current = identity();
    return store && current ? { store, identity: current, owner: {} } : null;
  });
  let shown: Identity | null = null;
  effect((onCleanup) => {
    const current = watch();
    shown = current?.identity ?? null;
    onCleanup(() => {
      shown = null;
      current?.store.unwatch(current.owner);
    });
  });
  effect(() => {
    const current = watch();
    const next = used();
    const visible = presented();
    if (current) {
      untracked(() =>
        current.store.watch(current.owner, { ...current.identity, used: next }, visible),
      );
    }
  });

  return {
    snapshot: read,
    async refresh() {
      const store = untracked(reports);
      const current = untracked(identity);
      if (!store || !current) {
        return;
      }
      const outcome = await store.refresh({ ...current, used: untracked(used) });
      if (
        shown === current &&
        untracked(presented) &&
        (outcome === "failed" || outcome === "offline")
      ) {
        showToast({
          message: t(
            outcome === "offline"
              ? "chat.sessionDetails.contextOffline"
              : "chat.sessionDetails.contextError",
          ),
          severity: "warning",
        });
      }
    },
  };
}
