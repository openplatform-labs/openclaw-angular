import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import type { SessionRowObservation } from "@ui/lib/sessions/session-capability.ts";
import {
  areUiSessionKeysEquivalent,
  parseAgentSessionKey,
  resolveUiConversationIdentity,
} from "@ui/lib/sessions/session-key.ts";
import {
  chatHistoryRequests,
  getAcceptedChatHistorySession,
} from "@ui/pages/chat/chat-history-state.ts";
import { chatSessionPresentationTitle } from "@ui/pages/chat/chat-pane-session-presentation.ts";
import { readChatSessionCommands } from "@ui/pages/chat/chat-session-commands.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { storeSignal } from "../../../core/state/store-signal";
import {
  cacheChatSessionSnapshot,
  readChatSessionSnapshot,
} from "../platform/session-message-cache";
import type { PaneState } from "./pane-state";

/** What is known of the session on screen: reported, cached, or taken from its transcript. */
export interface PaneSessionFacts extends Pick<
  PaneCore,
  | "title"
  | "resolveChatReadTarget"
  | "resourceSessionObservation"
  | "archived"
  | "transcriptSession"
  | "cachedSessionState"
  | "cachedSessionStatePending"
  | "cacheSessionState"
> {
  readonly gateway: Signal<ApplicationGatewaySnapshot>;
  readonly row: Signal<GatewaySessionRow | undefined>;
  readonly catalog: Signal<boolean>;
  readonly agentId: Signal<string>;
  /** The transcript of this connection was read, or could not be. */
  readonly transcriptReady: Signal<boolean>;
  /** The conversation has a session that the gateway confirmed. */
  readonly historyAccepted: Signal<boolean>;
  /** Follows the row of the session. Call it when the session, its agent or connection changed. */
  observe(): void;
}

type Observed = {
  readonly sessionKey: string;
  readonly agentId: string;
  readonly observation: SessionRowObservation;
};

/**
 * Port of resolveHeaderSessionTitle, resolveChatReadTarget, isCurrentSessionArchived and the cache
 * part of chat-pane-session-observation.ts. The live events apply the row to the run; this only
 * shows it.
 */
export function createPaneSessionFacts(options: {
  context: ApplicationContext;
  state: PaneState;
  routeSessionKey: Signal<string>;
}): PaneSessionFacts {
  const { context, routeSessionKey } = options;
  const { host, live, run, alive, ownsSnapshot } = options.state;
  const gateway = storeSignal(context.gateway, () => context.gateway.snapshot, {
    equal: Object.is,
  });
  const { chatSubmissions } = context;
  const submissions = storeSignal({ subscribe: chatSubmissions.subscribeCreate }, () =>
    chatSubmissions.readAcceptedCreate(),
  );
  const observed = signal<Observed | null>(null);
  const revision = signal(0);
  const changed = () => revision.update((value) => value + 1);

  // A row may change in place, so each publication of the list counts.
  const published = storeSignal(context.sessions, () => undefined);
  const row = computed(
    () => {
      published();
      return selectedChatSessionRow(host);
    },
    { equal: () => false },
  );
  const agentId = computed(() => resolveChatAgentId(host));
  const catalog = computed(() => parseCatalogSessionKey(host.sessionKey) !== null);

  const matches = (current: Observed | null): current is Observed =>
    current !== null &&
    host.connected &&
    current.sessionKey === host.sessionKey &&
    current.agentId === agentId() &&
    current.observation.isCurrent();
  const observation = computed(
    () => {
      revision();
      const current = observed();
      return matches(current) ? current.observation : null;
    },
    { equal: () => false },
  );
  const release = () => {
    observed()?.observation.dispose();
    observed.set(null);
  };
  const observe = () =>
    untracked(() => {
      if (!alive() || matches(observed())) {
        return;
      }
      release();
      const { sessionKey, sessions } = host;
      if (
        !host.connected ||
        !sessionKey.trim() ||
        catalog() ||
        !sessions.captureConnectionScope()
      ) {
        return;
      }
      const target = { key: sessionKey, agentId: agentId() };
      const next = sessions.observeRow(target, () => {
        changed();
        // The gateway replaced the session under this key: the list has a new row for it.
        queueMicrotask(() => {
          if (observed()?.observation === next && !next.isCurrent()) {
            observe();
          }
        });
      });
      observed.set({ sessionKey, agentId: target.agentId, observation: next });
      changed();
    });
  effect(() => {
    void [host.sessionKey, host.connected, host.client, agentId(), gateway()];
    observe();
  });
  inject(DestroyRef).onDestroy(() => untracked(release));

  const historyAccepted = computed(() => {
    run.load();
    return getAcceptedChatHistorySession(host) !== undefined;
  });
  const cachedPending = computed(
    () =>
      !host.connected ||
      (!observation()?.hasObserved && (!row() || host.sessions.state.resultCached === true)),
  );
  const readSnapshot = () => {
    const target = { sessionKey: host.sessionKey };
    if (!ownsSnapshot(target)) {
      return undefined;
    }
    const snapshot = readChatSessionSnapshot(host.chatMessagesBySession, host, target);
    return snapshot?.sessionId === host.currentSessionId ? snapshot : undefined;
  };
  const cacheRevision = signal(0);
  const cachedState = computed(() => {
    cacheRevision();
    published();
    run.load();
    return readSnapshot()?.sessionState;
  });
  const transcriptSession = computed(() => {
    if (catalog()) {
      return { selectedSession: undefined };
    }
    const reported = observation();
    const selectedSession = row() ?? reported?.row ?? undefined;
    // The commands are read from the field that the page state tracks.
    void host.chatSessionCommandCatalog;
    const skillCommands = readChatSessionCommands(host);
    run.load();
    if (
      reported?.hasObserved ||
      (selectedSession && !host.sessions.state.resultCached) ||
      !ownsSnapshot({ sessionKey: host.sessionKey })
    ) {
      return { selectedSession, skillCommands };
    }
    return {
      selectedSession,
      skillCommands,
      transcriptMetadata: readSnapshot()?.transcriptMetadata,
    };
  });

  return {
    gateway,
    row,
    catalog,
    agentId,
    historyAccepted,
    transcriptReady: computed(() => {
      const { phase } = run.load();
      return (
        host.connected &&
        host.client === gateway().client &&
        (phase === "committed" || phase === "failed")
      );
    }),
    title: computed(() => {
      run.load();
      const { transcriptMetadata, selectedSession } = transcriptSession();
      const { initialSnapshotHydration: hydration } = chatHistoryRequests(host);
      const created = submissions();
      const routeKey = routeSessionKey();
      return chatSessionPresentationTitle(
        host,
        selectedSession ?? transcriptMetadata,
        routeKey,
        Boolean(
          hydration?.titlePending && areUiSessionKeysEquivalent(hydration.sessionKey, routeKey),
        ),
        created && areUiSessionKeysEquivalent(created.creation.sessionKey, routeKey)
          ? (created.displayName ?? "")
          : undefined,
      );
    }),
    resolveChatReadTarget: computed(
      () => {
        const identity = resolveUiConversationIdentity(host, host.sessionKey);
        if (identity.agentId) {
          return identity;
        }
        run.load();
        const session = getAcceptedChatHistorySession(host);
        if (session && parseAgentSessionKey(session.key)) {
          return resolveUiConversationIdentity(host, session.key);
        }
        return session?.agentId && (session.key === "global" || session.key === "unknown")
          ? { sessionKey: session.key, agentId: session.agentId }
          : undefined;
      },
      {
        equal: (left, right) =>
          left?.sessionKey === right?.sessionKey && left?.agentId === right?.agentId,
      },
    ),
    resourceSessionObservation: observation,
    archived: computed(
      () =>
        host.selectedChatSessionArchived ||
        context.sessions.archiveVisibility(row()?.key ?? host.sessionKey) === "pending" ||
        host.sessionsResult?.sessions.some(
          (candidate) =>
            candidate.archived === true &&
            areUiSessionKeysEquivalent(candidate.key, host.sessionKey),
        ) === true,
    ),
    transcriptSession,
    cachedSessionState: cachedState,
    cachedSessionStatePending: cachedPending,
    cacheSessionState: (patch: Partial<ChatSessionStateSnapshot> = {}) =>
      untracked(() => {
        const snapshot = readSnapshot();
        if (!snapshot?.sessionState) {
          return;
        }
        const sessionState = {
          ...snapshot.sessionState,
          ...patch,
          parentSession: live.parentSession(),
        };
        if (JSON.stringify(snapshot.sessionState) !== JSON.stringify(sessionState)) {
          cacheChatSessionSnapshot(
            host.chatMessagesBySession,
            host,
            { sessionKey: host.sessionKey },
            { ...snapshot, sessionState },
          );
          cacheRevision.update((value) => value + 1);
        }
      }),
    observe,
  };
}
