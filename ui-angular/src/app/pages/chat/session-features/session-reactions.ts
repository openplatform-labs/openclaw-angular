import { computed, signal, type Signal } from "@angular/core";
import type {
  MessageReactionSummary,
  SessionReactionEvent,
  SessionReactionsListResult,
  SessionReactionsSetResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { canReactToSession } from "@ui/app/operator-access.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { scopedAgentParamsForSession } from "@ui/lib/sessions/navigation.ts";
import { uiSessionEventMatches } from "@ui/lib/sessions/session-key.ts";
import { showToast } from "@ui/lib/toast.ts";
import { projectChatMessageReactions } from "@ui/pages/chat/chat-message-reactions-snapshot.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import {
  cacheChatSessionSnapshot,
  readChatSessionSnapshot,
} from "@ui/pages/chat/session-message-cache.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import { currentSessionId, sessionEventHost, type PaneSources } from "./pane-parts";

type Reactions = Map<string, MessageReactionSummary[]>;
type PendingReaction = {
  messageId: string;
  emoji: string;
  remove: boolean;
  identity: MessageReactionSummary["identities"][number];
};

/** Everything that belongs to one conversation. Another one gets a new object. */
type ReactionTarget = {
  readonly key: string;
  readonly owner: ReturnType<typeof gatewayPresentationScope> | undefined;
  server: Reactions;
  /** The server state is known, from the cache or from the gateway. */
  hydrated: boolean;
  /** Connection of the last read. */
  readGeneration: number;
  /** Changes that arrive during a read are newer than its answer. */
  readUpdates: Reactions | undefined;
  /** Shown before the gateway confirms them. */
  readonly pending: Map<string, PendingReaction>;
  readonly revisions: Map<string, number>;
  readonly writes: Map<string, symbol>;
};

export interface SessionReactions {
  readonly byMessage: Signal<ReadonlyMap<string, MessageReactionSummary[]>>;
  readonly canReact: Signal<boolean>;
  sync(): void;
  reset(): void;
  cache(): void;
  handleEvent(event: SessionReactionEvent): void;
  set(messageId: string, emoji: string, remove: boolean): Promise<void>;
}

/** Emoji reactions on the messages of the session. */
export function createSessionReactions(core: PaneCore, sources: PaneSources): SessionReactions {
  const { host } = core;
  const { gateway } = core.context;
  const byMessage = signal<ReadonlyMap<string, MessageReactionSummary[]>>(new Map());

  const createTarget = (key: string, owner: ReactionTarget["owner"]): ReactionTarget => ({
    key,
    owner,
    server: new Map(),
    hydrated: false,
    readGeneration: -1,
    readUpdates: undefined,
    pending: new Map(),
    revisions: new Map(),
    writes: new Map(),
  });
  let current = createTarget("", undefined);

  const start = (key: string, owner: ReactionTarget["owner"]) => {
    current = createTarget(key, owner);
    byMessage.set(new Map());
  };

  const cache = () => {
    if (!current.hydrated || current.owner !== gatewayPresentationScope(gateway)) {
      return;
    }
    const target = { sessionKey: host.sessionKey };
    if (!core.ownsChatSnapshot(target)) {
      return;
    }
    const snapshot = readChatSessionSnapshot(host.chatMessagesBySession, host, target);
    if (!snapshot || snapshot.sessionId !== currentSessionId(core)) {
      return;
    }
    const messageReactions = projectChatMessageReactions(snapshot.messages, current.server);
    const entries = Object.entries(messageReactions);
    if (
      entries.length === Object.keys(snapshot.messageReactions ?? {}).length &&
      entries.every(([id, summaries]) => snapshot.messageReactions?.[id] === summaries)
    ) {
      return;
    }
    cacheChatSessionSnapshot(host.chatMessagesBySession, host, target, {
      ...snapshot,
      messageReactions,
    });
  };

  const publish = () => {
    const reactions: Reactions = new Map(current.server);
    for (const { messageId, emoji, remove, identity } of current.pending.values()) {
      const summaries = [...(reactions.get(messageId) ?? [])];
      const index = summaries.findIndex((summary) => summary.emoji === emoji);
      const identities = (summaries[index]?.identities ?? []).filter(
        ({ id }) => id !== identity.id,
      );
      if (!remove) {
        identities.push(identity);
      }
      if (identities.length > 0) {
        summaries.splice(index < 0 ? summaries.length : index, index < 0 ? 0 : 1, {
          emoji,
          count: identities.length,
          identities,
        });
      } else if (index >= 0) {
        summaries.splice(index, 1);
      }
      reactions.set(messageId, summaries);
    }
    byMessage.set(reactions);
    cache();
  };

  const sync = () => {
    const scope = core.captureConnectionScope();
    const { sessionKey } = host;
    const sessionId = currentSessionId(core);
    const available =
      Boolean(sessionId) &&
      !parseCatalogSessionKey(sessionKey) &&
      (!scope || isGatewayMethodAdvertised(gateway.snapshot, "session.reactions.list") === true);
    const key = available ? JSON.stringify([host.assistantAgentId, sessionKey, sessionId]) : "";
    const owner = gatewayPresentationScope(gateway);
    if (current.key !== key || current.owner !== owner) {
      start(key, owner);
    }
    if (!available) {
      return;
    }
    if (!current.hydrated && core.ownsChatSnapshot({ sessionKey })) {
      const snapshot = readChatSessionSnapshot(host.chatMessagesBySession, host, { sessionKey });
      if (snapshot?.sessionId === sessionId && snapshot?.messageReactions) {
        current.hydrated = true;
        current.server = new Map([...Object.entries(snapshot.messageReactions), ...current.server]);
        publish();
      }
    }
    if (
      !scope ||
      current.readGeneration === scope.generation ||
      pendingReconnectReply(scope.client)
    ) {
      return;
    }
    const target = current;
    const updates: Reactions = new Map();
    target.readGeneration = scope.generation;
    target.readUpdates = updates;
    const isCurrent = () =>
      current === target &&
      core.isConnectionScopeCurrent(scope) &&
      host.sessionKey === sessionKey &&
      currentSessionId(core) === sessionId;
    void scope.client
      .request<SessionReactionsListResult>("session.reactions.list", {
        sessionKey,
        ...scopedAgentParamsForSession(host, sessionKey),
      })
      .then((result) => {
        if (isCurrent() && result.sessionId === sessionId) {
          target.hydrated = true;
          target.server = new Map([...Object.entries(result.reactions), ...updates]);
          publish();
        }
      })
      .catch((error: unknown) => {
        if (isCurrent()) {
          host.chatError = formatUiError(error);
        }
      })
      .finally(() => {
        if (target.readUpdates === updates) {
          target.readUpdates = undefined;
        }
      });
  };

  const set = async (messageId: string, emoji: string, remove: boolean): Promise<void> => {
    const scope = core.captureConnectionScope();
    if (!canReact()) {
      return;
    }
    sync();
    const target = current;
    const { client, deferredIntentCount, deferredIntentDraining } = gateway.snapshot;
    // Offline, or behind other changes that wait for the connection.
    const deferredOwner =
      !scope || deferredIntentCount || deferredIntentDraining
        ? gatewayPresentationScope(gateway)
        : undefined;
    const { sessionKey } = host;
    const sessionId = currentSessionId(core);
    const params = {
      sessionKey,
      messageId,
      emoji,
      remove,
      ...scopedAgentParamsForSession(host, sessionKey),
    };
    const ownsTarget = () =>
      core.alive() &&
      current === target &&
      (deferredOwner
        ? gatewayPresentationScope(gateway) === deferredOwner
        : gateway.snapshot.client === client) &&
      host.sessionKey === sessionKey &&
      currentSessionId(core) === sessionId;
    const key = `reaction:${sessionKey}:${messageId}:${emoji}`;
    const self = gatewayPresentationScope(gateway).displayUser;
    const pending: PendingReaction | undefined =
      self?.identity?.type === "profile"
        ? { messageId, emoji, remove, identity: { id: self.identity.id, label: self.name } }
        : undefined;
    if (pending) {
      target.pending.set(key, pending);
      publish();
    }
    const run = async (requestClient: GatewayBrowserClient) => {
      const publicationScope = deferredOwner ? core.captureConnectionScope() : scope;
      const revision = target.revisions.get(messageId) ?? 0;
      const operation = Symbol("reaction");
      target.writes.set(messageId, operation);
      const isCurrent = () =>
        ownsTarget() &&
        target.writes.get(messageId) === operation &&
        publicationScope !== null &&
        core.isConnectionScopeCurrent(publicationScope);
      try {
        const { reactions } = await requestClient.request<SessionReactionsSetResult>(
          "session.reactions.set",
          params,
        );
        if (isCurrent() && (target.revisions.get(messageId) ?? 0) === revision) {
          target.server.set(messageId, reactions);
          target.readUpdates?.set(messageId, reactions);
        }
      } catch (error) {
        if (isCurrent()) {
          host.chatError = formatUiError(error);
          host.lastError = host.chatError;
        } else if (
          // The user left the conversation, or closed it, while the change waited for the
          // connection.
          pending &&
          !ownsTarget() &&
          gateway.snapshot.client === requestClient &&
          !requestClient.offlineRecoveryRetired &&
          gatewayPresentationScope(gateway) === deferredOwner
        ) {
          showToast({ severity: "error", message: formatUiError(error) });
        }
      } finally {
        const settled = pending !== undefined && target.pending.get(key) === pending;
        if (settled) {
          target.pending.delete(key);
        }
        if (target.writes.get(messageId) === operation) {
          target.writes.delete(messageId);
        }
        if (current === target && (settled || ownsTarget())) {
          publish();
        }
      }
    };
    if (scope && !deferredOwner) {
      await run(scope.client);
      return;
    }
    if (!pending) {
      return;
    }
    const discard = () => {
      if (ownsTarget() && target.pending.get(key) === pending) {
        target.pending.delete(key);
        publish();
      }
    };
    const accepted = gateway.defer({
      key,
      group: `sessions.lifecycle:${resolveChatAgentId(host)}:${sessionKey}`,
      run,
      discard,
    });
    if (!accepted) {
      discard();
    }
  };

  const canReact = computed(() =>
    canReactToSession(sources.gateway(), sources.row(), {
      archived: core.archived(),
      catalog: Boolean(parseCatalogSessionKey(host.sessionKey)),
    }),
  );

  return {
    byMessage: byMessage.asReadonly(),
    canReact,
    sync,
    reset: () => start("", undefined),
    cache,
    handleEvent: (event) => {
      if (
        !host.connected ||
        !uiSessionEventMatches(sessionEventHost(core), event.sessionKey, event.agentId) ||
        event.sessionId !== currentSessionId(core)
      ) {
        return;
      }
      sync();
      current.revisions.set(event.messageId, (current.revisions.get(event.messageId) ?? 0) + 1);
      current.readUpdates?.set(event.messageId, event.reactions);
      current.server.set(event.messageId, event.reactions);
      publish();
    },
    set,
  };
}
