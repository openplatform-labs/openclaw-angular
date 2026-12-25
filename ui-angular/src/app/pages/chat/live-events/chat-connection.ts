import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { pendingReconnectDispatch, pendingReconnectReply } from "@ui/app/connection-bootstrap.ts";
import { resolveControlUiAuthToken } from "@ui/app/control-ui-auth.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorSelfReadAccess } from "@ui/app/operator-access.ts";
import { browserPanelSurfaceUnavailableReason } from "@ui/app/panel-availability.ts";
import { isGatewayAvailable } from "@ui/lib/gateway-availability.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { resolveSessionKey } from "@ui/lib/sessions/navigation.ts";
import {
  isUiSelectedGlobalSessionKey,
  parseAgentSessionKey,
} from "@ui/lib/sessions/session-key.ts";
import { isTerminalAvailable } from "@ui/lib/terminal-availability.ts";
import {
  cachedChatAssistantIdentity,
  invalidateChatAvatarCache,
} from "@ui/pages/chat/chat-avatar.ts";
import {
  getChatHistoryLoadState,
  isChatHistoryLoading,
  synchronizeInitialChatSnapshotConnection,
} from "@ui/pages/chat/chat-history-state.ts";
import {
  disposeSelectedSessionMessageSubscription,
  syncSelectedSessionMessageSubscription,
} from "@ui/pages/chat/chat-history-subscription.ts";
import { applyChatAgentsList, resumePendingChatHistoryLoad } from "@ui/pages/chat/chat-history.ts";
import { markQueuedChatSendsWaitingForReconnect } from "@ui/pages/chat/chat-queue-reconnect.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { resumeStoredChatOutboxes } from "@ui/pages/chat/chat-send-actions.ts";
import { resetChatSending } from "@ui/pages/chat/chat-send-state.ts";
import { retireChatModelSelectionOwnership } from "@ui/pages/chat/chat-session.ts";
import {
  refreshChatModelAuthStatus,
  refreshPageChat,
  retireChatMetadataRequests,
} from "@ui/pages/chat/chat-state-refresh.ts";
import { releaseChatMediaResourceOwner } from "@ui/pages/chat/components/chat-message-media.ts";
import { retireSessionWorkspaceCheckout } from "@ui/pages/chat/components/chat-session-workspace.ts";
import { retireChatPrivateDisplay } from "@ui/pages/chat/history-merge.ts";
import { reconcileChatRunLifecycle, replayPendingChatAbort } from "@ui/pages/chat/run-lifecycle.ts";
import { cancelChatScroll } from "@ui/pages/chat/scroll.ts";
import { retireCachedPrivateDisplay } from "@ui/pages/chat/session-message-cache.ts";
import { resetToolStream } from "@ui/pages/chat/tool-stream-state.ts";
import type { ChatLiveContext, ChatLiveEventsOptions } from "./live-options";
import type { ChatSessionObservation } from "./session-observation";

type Client = ApplicationGatewaySnapshot["client"];

/**
 * Moves one pane from connection to connection: the parts of ChatPaneContext.applyGatewaySnapshot
 * (ui/src/pages/chat/chat-pane-context.ts) that concern the run, history, queue and identity.
 * `owner` is what the pane is registered under in the connection bootstrap.
 */
export function createChatConnection(
  options: ChatLiveEventsOptions,
  observation: ChatSessionObservation,
  owner: object,
) {
  const { host, context, engine } = options;
  const hooks = options.hooks ?? {};
  const lifecycle = createGatewayConnectionLifecycle({
    client: host.client,
    phase: host.connected ? "connected" : "stopped",
  });
  let generation = host.connectionEpoch;
  let startedClient: Client = null;
  let presentationOwner: ReturnType<typeof gatewayPresentationScope> | undefined;
  let outboxReady = false;
  let readsAvailable = false;

  const assistantAgentId = (snapshot: ApplicationGatewaySnapshot) =>
    parseAgentSessionKey(host.sessionKey)?.agentId ??
    options.agentId?.() ??
    context.agentSelection.state.selectedId ??
    snapshot.assistantAgentId;

  /** Ends everything that the previous connection could still answer or change. */
  const retireConnection = (next: ApplicationGatewaySnapshot, readerChanged: boolean) => {
    const clientReplaced = host.client !== next.client;
    if (host.chatSessionMessageSubscription) {
      disposeSelectedSessionMessageSubscription(host);
    }
    engine.suspend();
    cancelChatScroll(host);
    releaseChatMediaResourceOwner(host);
    if (host.connected) {
      if (next.phase === "connected") {
        markQueuedChatSendsWaitingForReconnect(host);
      }
      resetChatSending(host);
    }
    generation += 1;
    if (host.chatInputRecall) {
      host.chatInputRecall.pending = undefined;
    }
    invalidateChatAvatarCache(host);
    host.assistantIdentityRequestVersion += 1;
    hooks.onConnectionChanged?.({ clientReplaced, readerChanged });
    if (clientReplaced) {
      // Another gateway or account does not know this run, so there is nothing left to resume.
      reconcileChatRunLifecycle(host, {
        clearLocalRun: true,
        clearToolStream: true,
        clearRunStatus: true,
        publishRunState: false,
      });
      host.pendingAbort = null;
    }
    host.chatSessionApprovalQueue = [];
    host.chatSessionApprovalReplay = undefined;
    host.guardianNotices = [];
    host.pendingHistoryNotice = null;
    host.chatContextHandoff = null;
    host.providerPolicyNotice = null;
    engine.older.reset();
    host.chatLoading = false;
  };

  const start = (
    client: NonNullable<Client>,
    catalog: boolean,
    resumedHistory: ReturnType<typeof resumePendingChatHistoryLoad>,
    release: (() => void) | undefined,
  ) => {
    const startedGeneration = generation;
    const { sessionKey } = host;
    const isCurrent = () =>
      generation === startedGeneration &&
      startedClient === client &&
      host.client === client &&
      host.connected;
    const loadAgents = async () => {
      if (!isCurrent()) {
        return;
      }
      const reply = pendingReconnectReply(client);
      if (reply && (!(await reply) || !isCurrent() || host.sessionKey !== sessionKey)) {
        return;
      }
      const agentsList = await context.agents.ensureList();
      if (isCurrent() && agentsList) {
        applyChatAgentsList(host, agentsList, client);
        hooks.onAgentsLoaded?.();
      }
    };
    startedClient = client;
    hooks.onConnected?.(client, isCurrent);
    if (catalog) {
      void Promise.resolve(hooks.loadCatalog?.()).finally(() => void loadAgents());
      return;
    }
    const history = refreshPageChat(host, {
      startup: true,
      awaitHistory: true,
      deferBranches: true,
      historyLoad: resumedHistory,
    });
    if (release) {
      const releaseUnlessRecovering = () => {
        if (!client.recoveryScopeReady) {
          release();
        }
      };
      void history.then(releaseUnlessRecovering, releaseUnlessRecovering);
    }
    hooks.onStartupHistory?.(
      sessionKey,
      history.then(() => getChatHistoryLoadState(host).phase === "committed"),
    );
    void history.finally(() => void loadAgents());
    void refreshChatModelAuthStatus(host);
    void host.loadAssistantIdentity();
  };

  const applyConfig = (config: ChatLiveContext["config"]["current"]) => {
    host.terminalAvailable = isTerminalAvailable(context.gateway.snapshot, config.terminalEnabled);
    host.embedSandboxMode = config.embedSandboxMode;
    host.allowExternalEmbedUrls = config.allowExternalEmbedUrls;
    host.automaticallyFetchFavicons = config.automaticallyFetchFavicons;
  };

  const apply = (snapshot: ApplicationGatewaySnapshot) => {
    const { client } = snapshot;
    const connected = snapshot.phase === "connected";
    const previousAuth = resolveControlUiAuthToken(host);
    const previousOwner = presentationOwner;
    presentationOwner = gatewayPresentationScope(context.gateway);
    const userChanged = previousOwner !== undefined && previousOwner !== presentationOwner;
    const available = isGatewayAvailable(snapshot);
    const readsResumed = available && !readsAvailable;
    readsAvailable = available;
    const wasConnected = host.connected;
    const agentId = assistantAgentId(snapshot);
    const agentChanged = host.assistantAgentId !== agentId;
    const changed = lifecycle.transition(snapshot);
    const clientChanged = startedClient !== client;
    const readerChanged =
      userChanged ||
      client?.offlineRecoveryRetired === true ||
      (connected && !hasOperatorSelfReadAccess(snapshot.hello?.auth ?? null));
    const ownerChanged = host.client !== client || readerChanged;

    chatRunPresentation(host).batch(() => {
      if (changed || ownerChanged) {
        retireChatMetadataRequests(host, { keepPresentation: !ownerChanged });
      }
      if (changed) {
        retireConnection(snapshot, readerChanged);
      }
      if (changed || (agentChanged && isUiSelectedGlobalSessionKey(host, host.sessionKey))) {
        retireChatModelSelectionOwnership(host);
      }
      if (changed && connected) {
        // The previous roster must not override the defaults of the new hello.
        host.agentsList = null;
      }
      host.client = client;
      host.connected = connected;
      host.gatewayWorkPaused = connected && !available;
      host.connectionEpoch = generation;
      host.hello = snapshot.hello;
      host.selfUser = snapshot.selfUser ?? null;
      host.assistantAgentId = agentId;
      if (clientChanged) {
        hooks.onClientChanged?.(client);
      }
    });
    synchronizeInitialChatSnapshotConnection(host);

    const recoveryReady = available && Boolean(client?.recoveryScopeReady);
    const resumeOutboxes = recoveryReady && (clientChanged || !outboxReady);
    outboxReady = recoveryReady;
    const routeKey = options.routeSessionKey().trim();
    const catalog = parseCatalogSessionKey(routeKey) !== null;
    if (
      client &&
      (connected || snapshot.phase === "connecting" || snapshot.phase === "reconnecting") &&
      !catalog &&
      (changed || clientChanged)
    ) {
      void syncSelectedSessionMessageSubscription(host, {
        force: true,
        initialHistory: true,
        beforeHello: !connected,
      });
    }
    observation.synchronize();
    if (readsResumed && !changed && options.presented()) {
      hooks.onReadsResumed?.();
    }
    if (!connected && (wasConnected || changed)) {
      host.chatLoading = isChatHistoryLoading(getChatHistoryLoadState(host));
    }
    const resumedHistory =
      !wasConnected && connected ? resumePendingChatHistoryLoad(host, !catalog) : undefined;
    if (changed) {
      retireSessionWorkspaceCheckout(host);
    }
    const authChanged = previousAuth !== resolveControlUiAuthToken(host);
    if (changed || userChanged || authChanged) {
      retireChatPrivateDisplay(host);
      retireCachedPrivateDisplay(host.chatMessagesBySession);
    }
    if (!changed && authChanged) {
      releaseChatMediaResourceOwner(host);
    }
    host.canvasPluginSurfaceUrl = snapshot.canvasPluginSurfaceUrl;
    host.terminalAvailable = isTerminalAvailable(snapshot, context.config.current.terminalEnabled);
    const browserUnavailable = browserPanelSurfaceUnavailableReason(snapshot);
    host.browserPanelUnavailableReason = browserUnavailable;
    host.browserPanelAvailable = browserUnavailable === null;
    if (connected && host.pendingAbort) {
      void replayPendingChatAbort(host);
    }
    const canonicalKey = routeKey && !catalog ? resolveSessionKey(routeKey, snapshot.hello) : null;
    if (canonicalKey && canonicalKey !== routeKey && options.presented()) {
      hooks.onCanonicalSession?.(canonicalKey);
      if (host.sessionKey !== canonicalKey) {
        return;
      }
    }
    if (ownerChanged) {
      const identity = cachedChatAssistantIdentity(
        {
          sessionKey: host.sessionKey,
          assistantAgentId: host.assistantAgentId,
          hello: host.hello,
          agentsList: readerChanged ? null : context.agents.state.agentsList,
        },
        readerChanged ? undefined : context,
      );
      host.assistantName = identity.name;
      host.assistantAvatar = identity.avatar;
      host.assistantAvatarStatus = identity.avatarStatus ?? null;
      host.assistantAvatarReason = identity.avatarReason ?? null;
    }

    if (!connected) {
      if (wasConnected) {
        const sessionId = host.currentSessionId?.trim();
        if (sessionId) {
          host.reconnectResumeSessionId = sessionId;
        }
        markQueuedChatSendsWaitingForReconnect(host);
      }
      startedClient = null;
      hooks.onDisconnected?.();
      hooks.stopTalk?.();
      resetToolStream(host, { preserveStreamSegments: host.chatRunId !== null });
      return;
    }

    const dispatch = client && pendingReconnectDispatch(client);
    const release = dispatch?.owner === owner ? dispatch.release : undefined;
    if (client && (startedClient !== client || (changed && catalog))) {
      start(client, catalog, resumedHistory, release);
      if (catalog) {
        return;
      }
    }
    if (resumeOutboxes && !catalog) {
      hooks.beforeOutboxRecovery?.();
      const resumed = resumeStoredChatOutboxes(host);
      if (release) {
        void resumed.then(release, release);
      }
    } else if (clientChanged && (!available || !snapshot.hello?.auth?.recoveryScope)) {
      release?.();
    }
    hooks.reconcileApprovals?.();
  };

  return {
    apply,
    applyConfig,
    dispose() {
      generation += 1;
      startedClient = null;
      lifecycle.dispose();
      releaseChatMediaResourceOwner(host);
      retireChatPrivateDisplay(host);
      retireCachedPrivateDisplay(host.chatMessagesBySession);
    },
  };
}
