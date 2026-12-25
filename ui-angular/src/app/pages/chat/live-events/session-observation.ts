import { signal, untracked } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import { invalidateChatMetadataStore } from "@ui/lib/chat/chat-metadata-cache.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { visibleSessionMatches } from "@ui/lib/sessions/navigation.ts";
import {
  projectSessionResultRows,
  readSessionChangedEvent,
  reconcileSessionHistory,
} from "@ui/lib/sessions/reconcile.ts";
import type { SessionRowObservation } from "@ui/lib/sessions/session-capability.ts";
import {
  areUiSessionKeysEquivalent,
  isUiSelectedGlobalSessionKey,
  parseAgentSessionKey,
  uiConversationMatches,
} from "@ui/lib/sessions/session-key.ts";
import { resolveUiSessionPlacementParentKey } from "@ui/lib/sessions/sidebar-placement.ts";
import { resolveChatPaneParentSession } from "@ui/pages/chat/chat-pane-header-identity.ts";
import { createSessionObservationRefresh } from "@ui/pages/chat/chat-pane-state.ts";
import { holdProviderReviewQueuedInputs } from "@ui/pages/chat/chat-provider-review.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import { syncChatSending } from "@ui/pages/chat/chat-send-state.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import { handlePageGatewayEvent } from "@ui/pages/chat/chat-state-events.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { getChatSessionProjection } from "@ui/pages/chat/history-merge.ts";
import { replayPendingChatAbort } from "@ui/pages/chat/run-lifecycle.ts";
import {
  cacheChatSessionSnapshot,
  readChatSessionSnapshot,
} from "@ui/pages/chat/session-message-cache.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";
import type { ChatLiveEventsOptions } from "./live-options";

type Binding = {
  readonly key: string;
  readonly refresh: ReturnType<typeof createSessionObservationRefresh>;
  matchesPane(): boolean;
  observation: SessionRowObservation | null;
};

export type ChatParentSession = NonNullable<ChatSessionStateSnapshot["parentSession"]>;
export type ChatSessionObservation = ReturnType<typeof createChatSessionObservation>;

/**
 * Follows the row of the pane's session, and of its parent, in the shared session list. The list
 * decides which session.message and sessions.changed events are current before the run sees them.
 * Port of ui/src/pages/chat/chat-pane-session-observation.ts, which inherits from Solid classes.
 */
export function createChatSessionObservation(options: ChatLiveEventsOptions) {
  const { host, context, engine, hooks } = options;
  const revision = signal(0);
  const changed = () => untracked(() => revision.update((value) => value + 1));
  let selected: Binding | null = null;
  let parent: Binding | null = null;
  let modelParentRevision: string | undefined;

  const agentId = () => resolveChatAgentId(host);
  const current = (binding: Binding | null): SessionRowObservation | null =>
    binding?.matchesPane() && binding.observation?.isCurrent() ? binding.observation : null;
  const retireActions = () => hooks?.retireSessionActions?.();
  const hasTranscript = () =>
    Boolean(host.chatRunId) ||
    host.chatStream != null ||
    getChatSessionProjection(host).entries.some((entry) => !entry.pending);

  /** False while the pane still holds what another gateway or account sent. */
  const ownsSnapshot = () => {
    const target = { sessionKey: host.sessionKey };
    const { connection, snapshot } = context.gateway;
    return (
      resolveChatSnapshotKey(host, target) ===
      resolveChatSnapshotKey(
        {
          settings: connection,
          client: snapshot.client,
          hello: host.hello,
          assistantAgentId: host.assistantAgentId,
          agentsList: host.agentsList,
        },
        target,
      )
    );
  };

  const readCache = () => {
    const cached = ownsSnapshot()
      ? readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey: host.sessionKey })
      : undefined;
    return cached?.sessionId === host.currentSessionId ? cached : undefined;
  };

  const sessionPending = () =>
    !host.connected ||
    (!current(selected)?.hasObserved &&
      (!selectedChatSessionRow(host) || host.sessions.state.resultCached === true));

  const displayedParent = (row: GatewaySessionRow | undefined): ChatParentSession | null => {
    const observed = current(parent)?.row;
    const resolved = resolveChatPaneParentSession(row, observed ? [observed] : []);
    if (resolved || parent?.observation?.hasObserved) {
      return resolved;
    }
    const cached =
      resolveChatPaneParentSession(row, host.sessionsResult?.sessions ?? []) ??
      readCache()?.sessionState?.parentSession;
    if (
      !cached ||
      host.sessions.deletionState(
        cached.key,
        parseAgentSessionKey(cached.key)?.agentId ?? agentId(),
      )
    ) {
      return null;
    }
    const mayStillApply =
      sessionPending() && !row?.sidebarRoot && !row?.sidebarParentHidden && !row?.sidebarParentKey;
    return mayStillApply || resolveUiSessionPlacementParentKey(row) === cached.key ? cached : null;
  };

  const cacheSession = () => {
    const snapshot = readCache();
    if (!snapshot?.sessionState) {
      return;
    }
    const sessionState = {
      ...snapshot.sessionState,
      parentSession: displayedParent(selectedChatSessionRow(host)),
    };
    if (JSON.stringify(snapshot.sessionState) !== JSON.stringify(sessionState)) {
      cacheChatSessionSnapshot(
        host.chatMessagesBySession,
        host,
        { sessionKey: host.sessionKey },
        { ...snapshot, sessionState },
      );
      changed();
    }
  };

  const applyRow = (row: GatewaySessionRow | null, observedSessionId: string | null) => {
    const selectedAgentId = agentId();
    const result = host.sessionsResultAgentId === selectedAgentId ? host.sessionsResult : null;
    if (!row) {
      retireActions();
      const sessions = result?.sessions.filter(
        (candidate) =>
          !visibleSessionMatches(host, candidate.key, candidate.agentId) ||
          (observedSessionId !== null && candidate.sessionId !== observedSessionId),
      );
      if (result && sessions && sessions.length !== result.sessions.length) {
        host.sessionsResult = { ...result, sessions, count: sessions.length };
      }
      return;
    }
    if (!visibleSessionMatches(host, row.key, row.agentId ?? selectedAgentId)) {
      return;
    }
    const existing = row.sessionId
      ? result?.sessions.find(
          (candidate) =>
            candidate.sessionId === row.sessionId &&
            visibleSessionMatches(host, candidate.key, candidate.agentId),
        )
      : undefined;
    const previous = result?.sessions.find((candidate) =>
      visibleSessionMatches(host, candidate.key, candidate.agentId),
    );
    const projected =
      existing && existing.key !== row.key
        ? host.sessions.inheritRow({ ...row, key: existing.key }, row)
        : row;
    const next =
      result && existing
        ? projectSessionResultRows(
            result,
            result.sessions.map((candidate) => (candidate === existing ? projected : candidate)),
          )
        : reconcileSessionHistory(
            result,
            row,
            undefined,
            {
              resultAgentId: selectedAgentId,
              selectedGlobalAgentId: selectedAgentId,
              archivedFilter: row.archived ? "all" : host.sessionsArchivedFilter,
            },
            false,
            { project: (incoming, donor) => host.sessions.inheritRow(incoming, row, donor) },
          );
    if (row.providerReview) {
      holdProviderReviewQueuedInputs(host, row.key, row.agentId ?? selectedAgentId);
      const talk = host.realtimeTalk.snapshot;
      if (
        talk.realtimeTalkSession ||
        talk.realtimeTalkActive ||
        talk.realtimeTalkUseSystemDefault
      ) {
        hooks?.stopTalk?.({ preserveConversation: true });
      }
    }
    if (previous && previous.sessionId !== row.sessionId) {
      retireActions();
    }
    host.sessionsResult = next;
    host.sessionsResultAgentId = selectedAgentId;
  };

  const projectRow = () => {
    const observation = current(selected);
    if (observation?.hasObserved) {
      applyRow(observation.row, observation.sessionId);
      synchronizeParent();
    }
  };

  const retireParent = () => {
    const previous = parent;
    parent = null;
    previous?.observation?.dispose();
    if (previous) {
      changed();
    }
  };

  const synchronizeParent = () => {
    const owner = current(selected);
    const key = resolveUiSessionPlacementParentKey(owner?.row ?? undefined);
    const { client, sessions } = host;
    if (
      !host.connected ||
      !client ||
      !owner ||
      !key ||
      areUiSessionKeysEquivalent(key, host.sessionKey)
    ) {
      retireParent();
      return;
    }
    if (current(parent)) {
      parent?.refresh.retryFailedRead();
      return;
    }
    retireParent();
    const target = { key, agentId: parseAgentSessionKey(key)?.agentId ?? agentId() };
    const isBound = () => parent === binding && binding.matchesPane();
    const rebind = () => {
      if (isBound() && binding.observation && !binding.observation.isCurrent()) {
        synchronizeParent();
      }
    };
    const binding: Binding = {
      key,
      matchesPane: () =>
        host.connected &&
        host.client === client &&
        current(selected) === owner &&
        resolveUiSessionPlacementParentKey(owner.row ?? undefined) === key,
      observation: null,
      refresh: createSessionObservationRefresh(
        sessions,
        target,
        client,
        isBound,
        () => binding.observation,
        true,
      ),
    };
    parent = binding;
    const observation = sessions.observeRow(
      target,
      (_row, notification) => {
        if (isBound()) {
          cacheSession();
          changed();
          if (!notification?.eventPending) {
            rebind();
          }
        }
      },
      { onInvalidate: binding.refresh.refresh, onEvent: rebind },
    );
    binding.observation = observation;
    if (!isBound()) {
      observation.dispose();
      return;
    }
    cacheSession();
    changed();
    binding.refresh.refresh();
  };

  const retire = () => {
    modelParentRevision = undefined;
    retireParent();
    const previous = selected;
    selected = null;
    previous?.observation?.dispose();
    if (previous) {
      changed();
    }
  };

  const synchronize = (origin: { eventSessionId?: string | null } = {}) => {
    syncChatSending(host);
    const { sessions } = host;
    const scope =
      host.connected && host.sessionKey.trim() && !parseCatalogSessionKey(host.sessionKey)
        ? sessions.captureConnectionScope()
        : null;
    if (!scope) {
      retire();
      return;
    }
    if (current(selected)) {
      selected?.refresh.retryFailedRead();
      synchronizeParent();
      return;
    }
    const key = host.sessionKey;
    const target = { key, agentId: agentId() };
    const replacedSessionId = selected?.matchesPane() ? selected.observation?.sessionId : null;
    // A run or transcript on screen still belongs to the session that was observed until now.
    const retainedSessionId = hasTranscript() ? selected?.observation?.sessionId : null;
    retire();

    const ownsScope = () => host.connected && binding.matchesPane();
    const isBound = () => selected === binding && ownsScope();
    const matchesPending = (pending: NonNullable<typeof host.pendingAbort>) =>
      uiConversationMatches(host, pending.sessionKey, key, target.agentId, pending.agentId);
    const binding: Binding = {
      key,
      matchesPane: () =>
        host.sessionKey === key &&
        agentId() === target.agentId &&
        host.sessions === sessions &&
        sessions.isConnectionScopeCurrent(scope),
      observation: null,
      refresh: createSessionObservationRefresh(
        sessions,
        target,
        scope.client,
        isBound,
        () => binding.observation,
      ),
    };
    selected = binding;
    const observation = sessions.observeRow(
      target,
      (row, notification) => {
        if (isBound() && (row !== null || binding.observation?.hasObserved)) {
          if (!row && host.pendingAbort && matchesPending(host.pendingAbort)) {
            host.pendingAbort = null;
          }
          applyRow(row, binding.observation?.sessionId ?? null);
          synchronizeParent();
          if (host.pendingAbort) {
            void replayPendingChatAbort(host);
          }
          changed();
        }
        if (
          !notification?.eventPending &&
          isBound() &&
          binding.observation &&
          !binding.observation.isCurrent()
        ) {
          synchronize();
        }
      },
      {
        onInvalidate: (reason) => {
          if (isBound()) {
            hooks?.onSessionInvalidated?.(reason);
            if (reason === "runner-availability") {
              binding.refresh.refresh();
            }
          }
        },
        onEvent: (event, result) => {
          if (!isBound()) {
            return;
          }
          if (result.generationRejected) {
            synchronize();
            if (ownsScope()) {
              void resumeStoredChatOutboxes(host, event);
            }
            return;
          }
          const incoming = readSessionChangedEvent(event.payload);
          const names = (observed: SessionRowObservation | null | undefined) =>
            Boolean(
              incoming?.sessionId &&
              observed?.isCurrent() &&
              incoming.sessionId === observed.sessionId &&
              incoming.sessionId === observed.row?.sessionId &&
              uiConversationMatches(
                host,
                host.sessionKey,
                incoming.key,
                incoming.agentId ?? undefined,
              ),
            );
          let eventResult = result;
          let predecessorSessionId = retainedSessionId;
          if (binding.observation && !binding.observation.isCurrent()) {
            const previousSessionId = binding.observation.sessionId;
            predecessorSessionId = previousSessionId;
            synchronize({ eventSessionId: incoming?.sessionId });
            const replacement = current(selected);
            if (!ownsScope() || !replacement) {
              return;
            }
            if (incoming?.sessionId === previousSessionId || !names(replacement)) {
              void resumeStoredChatOutboxes(host, event);
              return;
            }
            eventResult = { applied: false };
          }
          const transcriptSessionId = host.currentSessionId ?? predecessorSessionId;
          if (
            names(selected?.observation) &&
            transcriptSessionId &&
            transcriptSessionId !== incoming?.sessionId &&
            (host.currentSessionId || hasTranscript())
          ) {
            // The event already belongs to the next session; never append it to the old transcript.
            void engine.refresh({ replaceSession: true });
            void resumeStoredChatOutboxes(host, event);
            return;
          }
          if (event.event === "session.message") {
            hooks?.onSessionMessage?.(event.payload);
          }
          handlePageGatewayEvent(host, event, options.presented, eventResult);
        },
      },
    );
    binding.observation = observation;
    if (!isBound()) {
      observation.dispose();
      return;
    }
    projectRow();
    changed();
    if (host.pendingAbort && !observation.hasObserved && matchesPending(host.pendingAbort)) {
      binding.refresh.refresh();
    } else if (
      options.presented() &&
      !observation.hasObserved &&
      parseAgentSessionKey(key) &&
      !isUiSelectedGlobalSessionKey(host, key)
    ) {
      const describe = async () => {
        const reply = !origin.eventSessionId && pendingReconnectReply(scope.client);
        if (
          reply &&
          (!(await reply) || !isBound() || !observation.isCurrent() || observation.hasObserved)
        ) {
          return;
        }
        const reconcile = observation.captureReconcile();
        const { session } = await sessions.describe({ key }, { client: scope.client });
        if (session && isBound() && !observation.hasObserved) {
          reconcile(session);
        }
      };
      // The session list or the next event brings the row when this read fails.
      void describe().catch(() => undefined);
    }
    const transcriptSessionId = host.currentSessionId ?? retainedSessionId;
    if (
      replacedSessionId &&
      observation.isCurrent() &&
      observation.sessionId &&
      observation.sessionId !== origin.eventSessionId &&
      observation.sessionId !== replacedSessionId &&
      observation.row?.sessionId === observation.sessionId &&
      transcriptSessionId &&
      transcriptSessionId !== observation.sessionId
    ) {
      void engine.refresh({ replaceSession: true });
    }
  };

  /** A session without its own model follows the model of its parent. */
  const refreshInheritedModel = (payload: unknown) => {
    const row = current(selected)?.row;
    const key = row?.parentSessionKey;
    if (
      !host.connected ||
      !host.client ||
      !key ||
      (row.modelOverrideSource != null && row.modelOverrideSource !== "inherited")
    ) {
      return;
    }
    const event = readSessionChangedEvent(payload);
    if (
      !event ||
      !uiConversationMatches(
        host,
        key,
        event.key,
        event.agentId,
        parseAgentSessionKey(key)?.agentId ?? agentId(),
      )
    ) {
      return;
    }
    const session = asNullableRecord(asNullableRecord(payload)?.session);
    const next =
      typeof session?.sessionModelRevision === "string"
        ? JSON.stringify([host.sessionKey, key, session.sessionModelRevision])
        : undefined;
    if (next && next === modelParentRevision) {
      return;
    }
    modelParentRevision = next;
    invalidateChatMetadataStore(
      host.client,
      { sessionKey: host.sessionKey, agentId: agentId() ?? undefined },
      undefined,
      "refresh",
      { commandsChanged: false, refreshSessionFacts: true },
    );
  };

  return {
    /** Changes whenever one of the readers below may answer differently. */
    revision: revision.asReadonly(),
    synchronize,
    retire,
    projectRow,
    cacheSession,
    refreshInheritedModel,
    ownsSnapshot,
    /** Null until the pane is connected and its session is known to the list. */
    observed: () => current(selected),
    sessionPending,
    cachedSession: () => (sessionPending() ? readCache()?.sessionState : undefined),
    displayedParent,
  };
}
