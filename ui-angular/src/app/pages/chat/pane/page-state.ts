import { getActiveConsumer } from "@angular/core/primitives/signals";
import { dispatchCommandClientPresentation } from "@ui/app/command-client-presentation.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { loadLocalUserIdentity } from "@ui/app/user-identity.ts";
import { currentDisplaySpeechConfig } from "@ui/lib/config/config-state-model.ts";
import { hasUnrestrictedModelCatalogSnapshot } from "@ui/lib/model-catalog-cache.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import { canonicalUiSessionKeyForPersistence } from "@ui/lib/sessions/session-key.ts";
import { resolveSpeechTextLimit } from "@ui/lib/speech-playback.ts";
import { loadPageAssistantIdentity } from "@ui/pages/chat/chat-assistant-identity.ts";
import { cachedChatAssistantIdentity } from "@ui/pages/chat/chat-avatar.ts";
import { createChatErrorState } from "@ui/pages/chat/chat-error-state.ts";
import {
  CHAT_HISTORY_RECOVERY_CHANGED_EVENT,
  CHAT_TRANSCRIPT_LOADING_CHANGED_EVENT,
} from "@ui/pages/chat/chat-history-events.ts";
import { loadChatHistory } from "@ui/pages/chat/chat-history.ts";
import { subscribeChatOutboxQueue } from "@ui/pages/chat/chat-outbox-queue.ts";
import { ChatPaneComposerHandoff } from "@ui/pages/chat/chat-pane-attachment-handoff.ts";
import {
  chatSessionPresentationKey,
  watchPresentation,
} from "@ui/pages/chat/chat-pane-session-presentation.ts";
import { initializeChatPaneSettings } from "@ui/pages/chat/chat-pane-startup-subscriptions.ts";
import { chatProviderReviewRow } from "@ui/pages/chat/chat-provider-review.ts";
import {
  attachChatRealtimePageActions,
  createInitialChatRealtimeState,
} from "@ui/pages/chat/chat-realtime.ts";
import { requestChatSend, resolveDisplayedLeafEntryId } from "@ui/pages/chat/chat-send-request.ts";
import type { ChatPageElement, ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { refreshPageChat } from "@ui/pages/chat/chat-state-refresh.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { RenderLifecycle } from "@ui/pages/chat/render-lifecycle.ts";
import { handleChatScroll, resetChatScroll, scheduleChatScroll } from "@ui/pages/chat/scroll.ts";
import { normalizeSidebarLayout } from "@ui/pages/chat/sidebar-layout.ts";
import { resetToolStream } from "@ui/pages/chat/tool-stream-state.ts";
import { createChatComposerHandlers } from "../composer-state";
import { projectChatFields } from "../platform/chat-field-projection";
import { cacheChatAvatarSource, type ChatMessageCache } from "../platform/session-message-cache";
import { createChatSendHandlers } from "../send-engine";
import { createPaneLightboxHandlers } from "./pane-lightbox";
import { createPaneSidebarHandlers } from "./pane-sidebar";

/**
 * The page state of one pane: the mutable object that the ui/src chat modules read and write.
 * Port of ui/src/pages/chat/chat-state-page.ts. Fields that a view shows are tracked when a
 * computed or effect reads them. The run, history and error fields are tracked by the run engine
 * and createPaneState, which own those subscriptions.
 */
export function createPageState(
  context: ApplicationContext,
  renderLifecycle: Pick<RenderLifecycle, "afterCommit">,
  page: ChatPageElement,
  chatMessagesBySession: ChatMessageCache = new Map(),
): ChatPageHost {
  const settings = loadSettings();
  const { agentsList } = context.agents.state;
  const { client, hello } = context.gateway.snapshot;
  const sessionKey = page.sessionKey?.trim() || settings.sessionKey;
  const assistantAgentId = page.agentId || context.agentSelection.state.selectedId;
  const layoutKey = canonicalUiSessionKeyForPersistence({ agentsList, hello }, sessionKey);
  const user = loadLocalUserIdentity();
  const config = context.config.current;
  const assistant = cachedChatAssistantIdentity(
    { sessionKey, assistantAgentId, agentsList, hello },
    context,
  );

  const tracked = {
    settings,
    inlineCommandPresentation: page.inlineCommandPresentation,
    chatSessionCommandCatalog: undefined,
    assistantName: assistant.name,
    assistantAvatar: assistant.avatar,
    assistantAvatarStatus: assistant.avatarStatus ?? null,
    assistantAvatarReason: assistant.avatarReason ?? null,
    embedSandboxMode: config.embedSandboxMode,
    allowExternalEmbedUrls: config.allowExternalEmbedUrls,
    automaticallyFetchFavicons: config.automaticallyFetchFavicons,
    client: null,
    connected: false,
    connectionEpoch: 0,
    mediaPolicyEpoch: 0,
    hello: null,
    selfUser: null,
    canvasPluginSurfaceUrl: null,
    terminalAvailable: false,
    browserPanelAvailable: false,
    browserPanelUnavailableReason: "disconnected",
    assistantAgentId,
    sessionKey,
    currentSessionId: undefined,
    chatLoading: false,
    chatHistoryPagination: { hasMore: false },
    chatSending: false,
    chatDisplayedLeafEntryId: undefined,
    chatBranches: [],
    chatReplyTarget: null,
    senderAgentAvatars: undefined,
    chatAvatarUrl: null,
    chatAvatarStatus: null,
    chatAvatarReason: null,
    chatModelSwitchPromises: {},
    chatModelPickerOpenSessionKey: null,
    chatModelsLoading: false,
    chatModelCatalog: [],
    chatModelCatalogInitialized: hasUnrestrictedModelCatalogSnapshot(client),
    chatModelSelectionPolicy: undefined,
    chatModelRecording: undefined,
    chatModelCatalogRetired: false,
    chatModelCatalogError: null,
    chatModelCatalogRefreshFailed: undefined,
    chatModelCatalogPendingProviders: undefined,
    chatAccountSelection: null,
    modelAuthStatusResult: null,
    sessionsLoading: false,
    sessionsError: null,
    selectedChatSessionArchived: false,
    selectedChatSessionIncognito: false,
    agentsList,
    pendingAbort: null,
    chatGoalDraftMode: null,
    chatSessionApprovalQueue: [],
    chatNewMessagesBelow: false,
    chatFollowLocked: false,
    chatReadingHistory: false,
    sidebarLayout: normalizeSidebarLayout(settings.sidebarSessionLayouts?.[layoutKey]),
    sidebarContent: null,
    imageLightbox: null,
  } satisfies Partial<ChatPageHost>;

  const plain = {
    uploadConfig: context.config,
    outboxRecovery: {
      gateway: context.gateway,
      retainedAttachmentIds: (attachments) =>
        ChatPaneComposerHandoff.retainedAttachmentIds(context, attachments),
    },
    sessions: context.sessions,
    readChatAgentsList: () =>
      context.agents.state.client === host.client ? context.agents.state.agentsList : null,
    hasPendingStoredInitialTurn: (key) => context.placementStartup.hasPendingStoredTurn(key),
    hasPendingInitialTurn: (key) => context.placementStartup.hasPendingTurn(key),
    chatSubmissions: context.chatSubmissions,
    reconcileApprovalTerminals: context.overlays?.reconcileApprovalTerminals,
    assistantIdentityRequestVersion: 0,
    userName: user.name,
    userAvatar: user.avatar,
    chatMessage: "",
    chatMessages: [],
    chatToolMessages: [],
    guardianNotices: [],
    providerPolicyNotice: null,
    chatVerboseLevel: null,
    chatQueueModeOverride: undefined,
    chatEffectiveQueueMode: undefined,
    chatAttachments: [],
    chatRunId: null,
    chatRunUsageById: new Map(),
    chatStream: null,
    chatStreamStartedAt: null,
    chatRunStartup: null,
    chatRunError: null,
    chatStreamSegments: [],
    chatReasoning: null,
    chatRunStatus: null,
    compactionStatus: null,
    fallbackStatus: null,
    chatContextHandoff: null,
    observerDigest: null,
    knownAgentRunIds: new Set(),
    waitingApprovalStatuses: new Map(),
    waitingApprovalResolvedIds: new Set(),
    modelAuthStatusRequestVersion: 0,
    sessionsResult: null,
    sessionsResultAgentId: null,
    sessionsArchivedFilter: "active",
    agentsSelectedId: assistantAgentId,
    refreshSessionsAfterChat: new Map(),
    pendingSessionMessageReloadSessionKey: null,
    chatSubmitGuards: new Set(),
    chatQueue: [],
    chatComposerFallbackByScope: {},
    chatSendingScopeKey: null,
    chatMessagesBySession,
    dispatchClientPresentation: (action) => dispatchCommandClientPresentation(context, action),
    basePath: context.basePath,
    resourceBasePath: context.resourceBasePath,
    chatLocalInputHistoryBySession: {},
    chatStreamRenderFrame: null,
    chatLastScrollTop: 0,
    chatLastScrollHeight: 0,
    chatHasAutoScrolled: false,
    imageLightboxRequestVersion: 0,
    toolStreamById: new Map(),
    toolStreamOrder: [],
    activityEventSeqById: new Map(),
    toolStreamSyncTimer: null,
    ...createInitialChatRealtimeState(),
    renderLifecycle,
    transcriptLoadingChanged: () => {
      page.transcriptLoadingChanged?.();
      page.dispatchEvent(
        new CustomEvent(CHAT_TRANSCRIPT_LOADING_CHANGED_EVENT, { bubbles: true, composed: true }),
      );
    },
    historyRecoveryChanged: () =>
      page.dispatchEvent(
        new Event(CHAT_HISTORY_RECOVERY_CHANGED_EVENT, { bubbles: true, composed: true }),
      ),
    sessionWorkspaceState: undefined,
  } satisfies Partial<ChatPageHost>;

  const fields: Partial<ChatPageHost> = Object.assign(createChatErrorState(), tracked, plain);
  // SAFETY: the methods that are still missing are assigned below, before anyone gets the object.
  const host = fields as ChatPageHost;

  Object.assign(
    host,
    createChatSendHandlers(host, context),
    createChatComposerHandlers(host, context.gateway),
    createPaneSidebarHandlers(host, () => page.getBoundingClientRect?.().width ?? 0),
    createPaneLightboxHandlers(host),
    {
      onChatSendDispatched: (source, runId) =>
        context.connectionBootstrap.prioritizeReconnect(source, { host, runId }),
      cacheChatAvatarSource: (agentId, source) =>
        cacheChatAvatarSource(chatMessagesBySession, host, host, agentId, source),
      refreshCurrentChat: () =>
        refreshPageChat(host, {
          historyLoad: loadChatHistory(host, { supersedeInFlight: true, fresh: true }),
        }),
      resetToolStream: () => resetToolStream(host),
      scrollToBottom: (options) => {
        resetChatScroll(host);
        scheduleChatScroll(host, true, Boolean(options?.smooth), { source: "manual" });
      },
      handleChatScroll: (event) => handleChatScroll(host, event),
      loadAssistantIdentity: () => {
        if (!host.connected) {
          const cached = cachedChatAssistantIdentity(host, context);
          host.assistantName = cached.name;
          host.assistantAvatar = cached.avatar;
          host.assistantAvatarStatus = cached.avatarStatus ?? null;
          host.assistantAvatarReason = cached.avatarReason ?? null;
        }
        return loadPageAssistantIdentity(host);
      },
    } satisfies Partial<ChatPageHost>,
  );
  initializeChatPaneSettings(host, page, context);
  attachChatRealtimePageActions(
    host,
    () => !chatProviderReviewRow(host)?.providerReview,
    (message, runId) =>
      requestChatSend(host, {
        message,
        runId,
        useTalkSettings: true,
        expectedLeafEntryId: resolveDisplayedLeafEntryId(host),
      }),
    async () => {
      const speech = () => currentDisplaySpeechConfig(context.runtimeConfig.state);
      if (!Object.hasOwn(speech() ?? {}, "tts")) {
        await context.runtimeConfig.ensureDisplayLoaded();
      }
      return resolveSpeechTextLimit(speech());
    },
  );

  trackQueue(host);
  trackSessionRows(host, context);
  Object.defineProperties(host, {
    sessionWorkspaceReadDisabledReason: {
      get: () => selectedChatSessionRow(host)?.workspaceReadDisabledReason,
    },
    sessionWorktreeRemoved: {
      get: () => (selectedChatSessionRow(host)?.worktreeState ?? "ready") !== "ready",
    },
  });
  // SAFETY: Object.keys names exactly the fields of this literal.
  return projectChatFields(host, Object.keys(tracked) as (keyof typeof tracked)[]);
}

/** The queue changes in place too, so every publication counts as a change. */
function trackQueue(host: ChatPageHost): void {
  let value = host.chatQueue;
  const queue = projectSource(host, {
    read: () => value,
    subscribe: subscribeChatOutboxQueue,
    equality: "revision",
  });
  Object.defineProperty(host, "chatQueue", {
    configurable: true,
    enumerable: true,
    get: () => (getActiveConsumer() ? queue.read() : value),
    set: (next: typeof value) => {
      value = next;
    },
  });
}

/** The sessions list is published often; readers hear of it when what the pane shows changed. */
function trackSessionRows(host: ChatPageHost, context: ApplicationContext): void {
  let changed: (() => void) | undefined;
  const presentation = projectSource(host, {
    read: (owner) =>
      chatSessionPresentationKey(
        owner,
        context.sessions.state,
        selectedChatSessionRow(owner),
        context.overlays?.snapshot?.approvalQueue,
      ),
    subscribe: (_owner, notify) => {
      changed = notify;
      const stop = watchPresentation(context.sessions, notify);
      return () => {
        changed = undefined;
        stop();
      };
    },
    equality: Object.is,
  });
  const track = <K extends "sessionsResult" | "sessionsResultAgentId">(
    key: K,
    written?: () => void,
  ) => {
    let value = host[key];
    Object.defineProperty(host, key, {
      configurable: true,
      enumerable: true,
      get() {
        if (getActiveConsumer()) {
          presentation.revision();
        }
        return value;
      },
      set(next: ChatPageHost[K]) {
        if (Object.is(value, next)) {
          return;
        }
        value = next;
        written?.();
        changed?.();
      },
    });
  };
  track("sessionsResult", () => {
    const workspace = host.sessionWorkspaceState;
    if (
      workspace?.diffContent &&
      workspace.sessionKey === host.sessionKey &&
      host.sessionWorktreeRemoved
    ) {
      // The differences belong to a checkout that no longer exists.
      if (host.sidebarContent === workspace.diffContent) {
        host.sidebarContent = null;
      }
      delete workspace.diffContent;
    }
  });
  track("sessionsResultAgentId");
}
