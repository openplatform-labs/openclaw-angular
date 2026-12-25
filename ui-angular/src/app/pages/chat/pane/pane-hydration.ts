import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { pendingReconnectReply, pendingReconnectReplyScope } from "@ui/app/connection-bootstrap.ts";
import { isGatewayAvailable } from "@ui/lib/gateway-availability.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { refreshChatBranches } from "@ui/pages/chat/chat-history-branches.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { scheduleControlUiAfterPaint } from "@ui/pages/chat/performance.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { PaneConnection } from "./pane-connection";
import type { PanePresentation } from "./pane-presentation";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

type ReplyScope = NonNullable<ReturnType<typeof pendingReconnectReplyScope>>;
type Hydration = { resume?: () => void; detailsOnly?: true };

/** Puts secondary reads off until the first transcript, or a restored reply, is on screen. */
export interface PaneHydration {
  /** The first transcript is not on screen yet. */
  readonly transcriptPending: Signal<boolean>;
  /** A reply is being restored after a reconnect, so the details load only on request. */
  readonly detailsDeferred: Signal<boolean>;
  requestDetails(): void;
  /** Waits for `committed` before the reads of a conversation start. */
  defer(sessionKey: string, committed: Promise<boolean>): void;
  /** Goes on where a hidden pane stopped. Returns `transcriptPending`. */
  resume(): boolean;
  retire(): void;
  /**
   * Whether reads that the transcript does not need may start. `explicit`: the reader asked for
   * them, so they do not wait for the transcript.
   */
  readsReady(explicit?: boolean): boolean;
}

export type PaneHydrationTasks = {
  /** The first transcript of this connection was committed and is about to be painted. */
  transcriptCommitted(): void;
  /** The deferred reads of the panels and of the session features. */
  hydrate(): void;
  markRead(row: GatewaySessionRow | undefined): void;
  refreshPullRequests(options?: { refresh?: boolean }): void;
};

/** Port of the hydration part of ui/src/pages/chat/chat-pane-session.ts. */
export function createPaneHydration(options: {
  context: ApplicationContext;
  state: PaneState;
  connection: PaneConnection;
  facts: PaneSessionFacts;
  presentation: PanePresentation;
  tasks: PaneHydrationTasks;
}): PaneHydration {
  const { context, connection, facts, presentation, tasks } = options;
  const { host, presented, alive } = options.state;
  const hydration = signal<Hydration | null>(null);
  const details = signal<{ scope: ReplyScope; sessionKey: string } | null>(null);
  const replyScope = signal<ReplyScope | undefined>(undefined);
  const visible = () => presented() && presentation.documentVisible();

  /** The bootstrap keeps the reply to itself; its promise settles when it is no longer pending. */
  const followReply = () => {
    if (!alive()) {
      return;
    }
    const { client } = context.gateway.snapshot;
    const scope = client ? pendingReconnectReplyScope(client) : undefined;
    if (scope !== replyScope()) {
      replyScope.set(scope);
      void (client && pendingReconnectReply(client))?.then(
        () => untracked(followReply),
        () => untracked(followReply),
      );
    }
  };
  untracked(followReply);
  const stopGateway = context.gateway.subscribe(() => untracked(followReply));

  const detailsDeferred = computed(() => {
    const scope = replyScope();
    const requested = details();
    return Boolean(
      scope && (requested?.scope !== scope || requested.sessionKey !== host.sessionKey),
    );
  });
  const transcriptPending = computed(() => {
    const current = hydration();
    return current !== null && !current.detailsOnly;
  });
  const retire = () => {
    hydration.set(null);
    details.set(null);
  };
  inject(DestroyRef).onDestroy(() => {
    stopGateway();
    untracked(retire);
  });

  const defer = (sessionKey: string, committed: Promise<boolean>) => {
    followReply();
    let current: Hydration = {};
    hydration.set(current);
    const generation = connection.connectionGeneration();
    const { client } = host;
    const requested = details();
    if (requested && (requested.sessionKey !== sessionKey || requested.scope !== replyScope())) {
      details.set(null);
    }
    const isCurrent = () =>
      alive() &&
      hydration() === current &&
      connection.connectionGeneration() === generation &&
      host.connected &&
      host.client === client &&
      host.sessionKey === sessionKey;
    const retireIfCurrent = () => {
      if (hydration() === current) {
        retire();
      }
    };
    const schedule = (historyCommitted: boolean): void =>
      untracked(() => {
        if (!isCurrent()) {
          retireIfCurrent();
          return;
        }
        if (historyCommitted && !current.detailsOnly) {
          tasks.transcriptCommitted();
        }
        if (!visible()) {
          current.resume = () => schedule(historyCommitted);
          return;
        }
        current.resume = undefined;
        scheduleControlUiAfterPaint(host, () => untracked(() => painted(historyCommitted)));
      });
    const painted = (historyCommitted: boolean) => {
      if (!isCurrent()) {
        retireIfCurrent();
        return;
      }
      if (!visible()) {
        current.resume = () => schedule(historyCommitted);
        return;
      }
      const reply = client && pendingReconnectReply(client);
      if (reply) {
        followReply();
        if (!current.detailsOnly) {
          current = { detailsOnly: true };
          hydration.set(current);
        }
        tasks.refreshPullRequests();
        void reply.then((resume) => (resume ? schedule(historyCommitted) : retireIfCurrent()));
        return;
      }
      retireIfCurrent();
      if (historyCommitted) {
        tasks.markRead(selectedChatSessionRow(host));
      }
      tasks.hydrate();
      void refreshChatBranches(host, { ifStale: true });
      tasks.refreshPullRequests();
    };
    void committed.then(schedule, () => schedule(false));
  };

  return {
    transcriptPending,
    detailsDeferred,
    requestDetails: () =>
      untracked(() => {
        followReply();
        const scope = replyScope();
        if (alive() && host.connected && scope && presented() && detailsDeferred()) {
          details.set({ scope, sessionKey: host.sessionKey });
          tasks.refreshPullRequests({ refresh: true });
        }
      }),
    defer: (sessionKey, committed) => untracked(() => defer(sessionKey, committed)),
    resume: () =>
      untracked(() => {
        const current = hydration();
        const resume = current?.resume;
        if (current && resume) {
          current.resume = undefined;
          resume();
        }
        return transcriptPending();
      }),
    retire: () => untracked(retire),
    readsReady: (explicit = false) =>
      host.connected &&
      isGatewayAvailable(facts.gateway()) &&
      visible() &&
      (explicit ||
        (!transcriptPending() &&
          (parseCatalogSessionKey(host.sessionKey) !== null ||
            facts.transcriptReady() ||
            facts.historyAccepted()))),
  };
}

/** True while a reply of this connection is being restored; other reads wait for it. */
export const restoresReply = (client: GatewayBrowserClient | null): boolean =>
  client !== null && pendingReconnectReply(client) !== undefined;
