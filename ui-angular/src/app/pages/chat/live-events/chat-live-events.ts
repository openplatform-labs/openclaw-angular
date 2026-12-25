import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import { isConversationConfigChange } from "@openclaw-src/config/read-dependencies.ts";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import { modelAuthEventInvalidates } from "@ui/lib/model-auth-request-state.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import {
  buildAgentMainSessionKey,
  isUiSelectedGlobalSessionKey,
  resolveUiConfiguredMainKey,
} from "@ui/lib/sessions/session-key.ts";
import {
  invalidateChatAvatarCache,
  refreshChatAvatar,
  refreshSenderAgentAvatars,
} from "@ui/pages/chat/chat-avatar.ts";
import { cacheChatComposerAgentDefault } from "@ui/pages/chat/chat-composer-snapshot.ts";
import { commitCurrentChatHistorySnapshot } from "@ui/pages/chat/chat-history-snapshot.ts";
import { syncSelectedSessionMessageSubscription } from "@ui/pages/chat/chat-history-subscription.ts";
import { disposeChatLiveEvents } from "@ui/pages/chat/chat-live-events.ts";
import { subscribeChatPaneSnapshotInvalidation } from "@ui/pages/chat/chat-pane-startup-subscriptions.ts";
import { applySelectedSessionProjection } from "@ui/pages/chat/chat-pane-state.ts";
import {
  flushChatQueueForEvent,
  resumeStoredChatOutboxes,
} from "@ui/pages/chat/chat-send-actions.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import { cancelChatModelRecovery } from "@ui/pages/chat/chat-session.ts";
import {
  handlePageGatewayEvent,
  reconcileChatRunAfterSessionPublication,
} from "@ui/pages/chat/chat-state-events.ts";
import {
  applySelectedChatAgent,
  refreshChatModelAuthStatus,
  retireChatMetadataRequests,
} from "@ui/pages/chat/chat-state-refresh.ts";
import { resolveChatAgentId, selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { replayPendingChatAbort } from "@ui/pages/chat/run-lifecycle.ts";
import type { GatewayEvent } from "../../../core/gateway/gateway.service";
import { createChatConnection } from "./chat-connection";
import { createChatForeground } from "./chat-foreground";
import type { ChatLiveEventsOptions } from "./live-options";
import { createChatSessionObservation, type ChatParentSession } from "./session-observation";

export type ChatLiveEvents = {
  /** What the cache knows about the session until the gateway reports it. For the run engine. */
  readonly cachedSession: Signal<ChatSessionStateSnapshot | undefined>;
  /** The reported row of the session; null while none was reported or when it was deleted. */
  readonly observedSession: Signal<GatewaySessionRow | null>;
  /** The conversation that this one was started from. */
  readonly parentSession: Signal<ChatParentSession | null>;
  /** Call after `host.sessionKey` or its agent changed. */
  syncSession(): void;
  /** Call when `presented` or `foreground` changed. */
  syncForeground(): void;
};

/**
 * Connects one pane to the gateway: connection changes, run events, the session row, stored
 * messages and the sessions list. Create it once per host in the pane's injection context, after
 * the cached transcript was applied and after the run engine. It ends with that context.
 */
export function createChatLiveEvents(options: ChatLiveEventsOptions): ChatLiveEvents {
  const { host, context, hooks } = options;
  const { sessions } = host;
  const owner = {};
  const observation = createChatSessionObservation(options);
  const connection = createChatConnection(options, observation, owner);
  const foreground = createChatForeground(options, owner);
  let destroyed = false;
  let publishedList: { revision: number; outboxState?: string } | undefined;

  const isCatalog = () => parseCatalogSessionKey(host.sessionKey) !== null;

  const applySessions = (state: typeof sessions.state) => {
    const { canonicalListRevision: revision, presentation } = sessions;
    const previous = publishedList;
    const listPublished = previous !== undefined && revision > previous.revision;
    const agentId = resolveChatAgentId(host);
    const deletion = sessions.deletionState(host.sessionKey, agentId);
    if (!isUiSelectedGlobalSessionKey(host, host.sessionKey) || presentation.agentId === agentId) {
      host.sessionsResult = presentation.result;
      host.sessionsResultAgentId = presentation.agentId;
    }
    observation.projectRow();
    host.sessionsLoading = state.loading;
    host.sessionsError = state.error;
    if (host.connected && host.pendingAbort) {
      void replayPendingChatAbort(host);
    }
    const session = selectedChatSessionRow(host);
    if (host.client && pendingReconnectReply(host.client)) {
      foreground.sync();
    }
    if (
      (!state.resultCached || observation.observed()?.hasObserved) &&
      session?.sessionId &&
      session.sessionId === host.currentSessionId &&
      observation.ownsSnapshot()
    ) {
      commitCurrentChatHistorySnapshot(host, undefined, session);
      observation.cacheSession();
    }
    const outboxState = session
      ? JSON.stringify([
          host.sessionKey,
          resolveChatAgentId(host),
          session.sessionId,
          session.status,
          isSessionRunStateActive(session),
          session.lastRunId,
          session.activeLeafEntryId,
        ])
      : undefined;
    publishedList = {
      revision,
      outboxState: listPublished ? outboxState : previous?.outboxState,
    };
    applySelectedSessionProjection(host, session);
    hooks?.onSelectedSession?.(session);
    if (deletion) {
      const fallbackKey = buildAgentMainSessionKey({
        agentId: resolveChatAgentId(host),
        mainKey: resolveUiConfiguredMainKey({
          agentsList: context.agents.state.agentsList,
          hello: context.gateway.snapshot.hello,
        }),
      });
      hooks?.onSessionDeleted?.(host.sessionKey, fallbackKey, deletion === "pending");
      return;
    }
    const completed = reconcileChatRunAfterSessionPublication(host, options.presented());
    hooks?.reconcileApprovals?.();
    if (completed) {
      void resumeStoredChatOutboxes(host);
    } else if (
      listPublished &&
      previous.outboxState !== outboxState &&
      session &&
      !isSessionRunStateActive(session) &&
      host.chatQueue.length > 0
    ) {
      void flushChatQueueForEvent(host);
    }
  };

  const applyEvent = (event: GatewayEvent) => {
    if (modelAuthEventInvalidates(event)) {
      host.modelAuthStatusResult = null;
      void refreshChatModelAuthStatus(host);
    }
    const rowEvent = event.event === "sessions.changed" || event.event === "session.message";
    const configChanged = isConversationConfigChange(event);
    if (event.event === "sessions.changed") {
      observation.refreshInheritedModel(event.payload);
    }
    if (
      configChanged ||
      (event.event === "sessions.changed" && asNullableRecord(event.payload)?.reason === "sharing")
    ) {
      host.mediaPolicyEpoch = (host.mediaPolicyEpoch ?? 0) + 1;
    }
    hooks?.onEvent?.(event);
    if (rowEvent) {
      // The observation delivers these once the sessions list has accepted their row.
      return;
    }
    if (configChanged || event.event === "agent.identity.changed") {
      invalidateChatAvatarCache(host);
      void refreshChatAvatar(host);
      void refreshSenderAgentAvatars(host);
    }
    if (!isCatalog()) {
      handlePageGatewayEvent(host, event, options.presented);
      if (event.event === "node.runnerInventory.changed") {
        hooks?.onSessionInvalidated?.(event.event);
      }
    }
  };

  const applyAgent = (selectedId: string | null) => {
    applySelectedChatAgent(host, options.agentId?.() ?? selectedId);
    observation.synchronize();
    foreground.sync();
    void syncSelectedSessionMessageSubscription(host);
  };

  // Reads and retained replies report through this host field that the transcript came or went.
  const reportLoading = host.transcriptLoadingChanged;
  host.transcriptLoadingChanged = () => {
    untracked(() => foreground.sync());
    reportLoading?.();
  };

  const stops = untracked(() => {
    connection.applyConfig(context.config.current);
    applySessions(sessions.state);
    connection.apply(context.gateway.snapshot);
    foreground.sync();
    return [
      context.gateway.subscribe((snapshot) => {
        connection.apply(snapshot);
        foreground.sync();
      }),
      context.agentSelection.subscribe((state) => applyAgent(state.selectedId)),
      context.gateway.subscribeEvents(applyEvent),
      context.config.subscribe(connection.applyConfig),
      sessions.subscribe(applySessions),
      context.agentIdentity.subscribe(() => void host.loadAssistantIdentity()),
      context.agents.subscribe(() => cacheChatComposerAgentDefault(host)),
      subscribeChatPaneSnapshotInvalidation(() => host, hooks?.onSnapshotInvalidated),
    ];
  });

  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    for (const stop of stops) {
      stop();
    }
    host.transcriptLoadingChanged = reportLoading;
    disposeChatLiveEvents(host);
    cancelChatModelRecovery(host);
    observation.retire();
    foreground.dispose();
    invalidateChatAvatarCache(host);
    retireChatMetadataRequests(host);
    connection.dispose();
  });

  return {
    cachedSession: computed(() => {
      observation.revision();
      return observation.cachedSession();
    }),
    observedSession: computed(() => {
      observation.revision();
      return observation.observed()?.row ?? null;
    }),
    parentSession: computed(() => {
      observation.revision();
      return observation.displayedParent(selectedChatSessionRow(host));
    }),
    syncSession: () =>
      untracked(() => {
        if (!destroyed) {
          observation.synchronize();
          foreground.sync();
        }
      }),
    syncForeground: () => untracked(() => !destroyed && foreground.sync()),
  };
}
