import { outboxOwnerKey } from "@ui/lib/chat/outbox-owner-registry.ts";
import {
  getAcceptedChatHistorySession,
  getChatHistoryLoadState,
} from "@ui/pages/chat/chat-history-state.ts";
import { subscribeChatOutboxQueue } from "@ui/pages/chat/chat-outbox-queue.ts";
import { reconnectChatRunId } from "@ui/pages/chat/chat-queue-reconnect.ts";
import { reconcileRetainedReconnectReply } from "@ui/pages/chat/chat-reconnect-reply-render.ts";
import { clearRetainedReconnectReply } from "@ui/pages/chat/chat-reconnect-reply.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { subscribeQueuedMessageEdit } from "@ui/pages/chat/queued-message-edit.ts";
import { resolveChatSnapshotKey } from "@ui/pages/chat/session-snapshot-key.ts";
import type { ChatLiveEventsOptions } from "./live-options";

/**
 * Tells the connection which reply the reader waits for, so that after a reconnect it is restored
 * before background reads. `owner` identifies the pane to the connection bootstrap.
 */
export function createChatForeground(
  options: Pick<ChatLiveEventsOptions, "host" | "context" | "foreground">,
  owner: object,
) {
  const { host, context } = options;
  let disposed = false;
  const replyRunId = () =>
    disposed ? undefined : reconnectChatRunId(host, selectedChatSessionRow(host));

  const transcriptReady = () => {
    if (!host.connected || host.client !== context.gateway.snapshot.client) {
      return false;
    }
    const { phase } = getChatHistoryLoadState(host);
    return phase === "committed" || phase === "failed";
  };

  const sync = () => {
    if (disposed || !options.foreground()) {
      clearRetainedReconnectReply(host, undefined, false);
      context.connectionBootstrap.setForegroundPane(owner, null);
      return;
    }
    replyRunId();
    reconcileRetainedReconnectReply(host);
    context.connectionBootstrap.setForegroundPane(owner, {
      sessionKey: resolveChatSnapshotKey(host, { sessionKey: host.sessionKey }),
      client: host.client,
      ready: transcriptReady() || getAcceptedChatHistorySession(host) !== undefined,
      replyHost: host,
      replyRunId,
      replyScope: () => {
        if (disposed || (host.connected && host.client?.recoveryScopeReady === false)) {
          return undefined;
        }
        const rosterSessionId = selectedChatSessionRow(host)?.sessionId ?? null;
        return {
          ownerKey: outboxOwnerKey(host),
          sessionId: host.currentSessionId ?? rosterSessionId,
          rosterSessionId,
        };
      },
      unattemptedSend: (runId) =>
        !disposed &&
        !host.chatRunId &&
        host.chatQueue.some(
          (item) =>
            item.sendRunId === runId &&
            item.sendAttempts === 0 &&
            item.sendState === "waiting-reconnect" &&
            !item.retryAbortedAttempt,
        ),
    });
  };

  /** Lets background reads go on as soon as the reply is on screen or another turn took over. */
  const reconcile = () => {
    reconcileRetainedReconnectReply(host);
    context.connectionBootstrap.reconcileReply(owner);
  };
  const stops = [
    chatRunPresentation(host).subscribeNonText(reconcile),
    subscribeChatOutboxQueue(host, reconcile),
    subscribeQueuedMessageEdit(host, reconcile),
  ];

  return {
    sync,
    dispose() {
      for (const stop of stops) {
        stop();
      }
      disposed = true;
      sync();
    },
  };
}
