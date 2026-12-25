import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import type { SessionSuggestionEvent, SessionTypingEvent } from "@openclaw/gateway-protocol";
import { asNonArrayRecord } from "@openclaw/normalization-core/record-coerce";
import { isConversationConfigChange } from "@openclaw-src/config/read-dependencies.js";
import { hasOperatorWriteAccess } from "@ui/app/operator-access.ts";
import { hasMultiplePresenceIdentities } from "@ui/lib/presence-users.ts";
import { isSessionReactionEvent } from "@ui/lib/protocol-validators.generated/activity.js";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import { currentParticipantSessionApproval } from "@ui/pages/chat/session-approval-projection.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-state-route.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { PaneSessionFeatures } from "../../../chat/contracts/pane-session-features";
import { createSessionComposerModel, type SessionComposerModel } from "./composer-model";
import { createPaneSources } from "./pane-parts";
import { createPanelToggles } from "./panel-toggles";
import { createProviderReview, type ProviderReview } from "./provider-review";
import { createSessionPublication, type SessionPublication } from "./publication";
import { createSessionActions, type SessionActions } from "./session-actions";
import { createSessionDetails, type SessionDetailsModel } from "./session-details";
import { createSessionHeader, type SessionHeader, type SessionHeaderModel } from "./session-header";
import { createSessionMenu, type SessionMenu } from "./session-menu";
import { createUsageLimit, pendingApproval } from "./session-notices";
import { createSessionOwners, type SessionOwners } from "./session-owners";
import { createSessionReactions } from "./session-reactions";
import { createSessionSharing, type SessionSharing } from "./session-sharing";
import { createSessionSuggestions } from "./session-suggestions";
import { createSessionTyping } from "./session-typing";

/** PaneSessionFeatures with what only the views of the header, the menu and the composer need. */
export interface ChatSessionFeatures extends PaneSessionFeatures {
  readonly header: Signal<SessionHeaderModel | null>;
  readonly details: Signal<SessionDetailsModel | null>;
  readonly headerActions: Omit<SessionHeader, "model">;
  /** Rename, workspace, archive and the other actions of the session. */
  readonly actions: SessionActions;
  readonly menu: SessionMenu;
  readonly owners: SessionOwners;
  readonly sharing: SessionSharing;
  readonly publication: SessionPublication;
  readonly composer: SessionComposerModel;
  readonly providerReview: ProviderReview;
  readonly usageLimit: ReturnType<typeof createUsageLimit>;
  /** Another participant must approve something before the reply goes on. */
  readonly participantApprovalPending: Signal<boolean>;
}

/** Call it after CreatePanePanels, in the injection context of the pane. */
export function createPaneSessionFeatures(core: PaneCore, panels: PanePanels): ChatSessionFeatures {
  const { context, host } = core;
  const sources = createPaneSources(core);
  const hasMultipleIdentities = computed(() => hasMultiplePresenceIdentities(core.presence()));
  /** `presence` is already the new one when its event arrives. */
  let hadMultipleIdentities = untracked(hasMultipleIdentities);

  const actions = createSessionActions(core, sources);
  const sharing = createSessionSharing(core, sources);
  const suggestions = createSessionSuggestions(core, sources, hasMultipleIdentities);
  const typing = createSessionTyping(core, hasMultipleIdentities);
  const reactions = createSessionReactions(core, sources);
  const publication = createSessionPublication(core, panels, sources);
  const composer = createSessionComposerModel(core, sources);
  const header = createSessionHeader(core, panels, sources, { actions, sharing });
  const owners = createSessionOwners(context);
  const menu = createSessionMenu(core, sources, {
    actions,
    owners,
    workspaceRoot: header.workspaceRoot,
    stopDisabledReason: computed(() => header.placementReasons().reclaimDisabledReason),
    loadWorkspace: header.loadWorkspace,
  });
  const details = createSessionDetails(core, panels, sources, {
    sharing,
    publication: publication.view,
    publicationTasks: publication.tasks,
    header: header.model,
    peopleMentions: header.peopleMentions,
  });
  const providerReview = createProviderReview(host, {
    published: sources.row,
    canWrite: computed(
      () =>
        host.connected &&
        hasOperatorWriteAccess(sources.gateway().hello?.auth ?? null) &&
        !core.run.participationBlocked() &&
        !core.archived(),
    ),
  });
  createPanelToggles(core, panels);

  const isCatalog = () => parseCatalogSessionKey(host.sessionKey) !== null;
  const syncTarget = () => {
    if (suggestions.syncTarget()) {
      typing.clear();
    }
  };
  const followPresence = () => {
    const before = hadMultipleIdentities;
    hadMultipleIdentities = untracked(hasMultipleIdentities);
    typing.prune();
    if (!hadMultipleIdentities) {
      suggestions.reset();
      typing.clear();
    } else if (!before) {
      void suggestions.refresh();
    }
  };

  const stopGateway = context.gateway.subscribe(() => untracked(actions.followGateway));
  inject(DestroyRef).onDestroy(() => {
    stopGateway();
    suggestions.reset();
    typing.clear();
    reactions.reset();
    actions.closeContinueInTerminal();
  });

  const { model: _model, ...headerActions } = header;
  return {
    hooks: {
      onConnectionChanged: ({ readerChanged }) => {
        hadMultipleIdentities = untracked(hasMultipleIdentities);
        actions.closeContinueInTerminal();
        sharing.reset();
        suggestions.reset();
        typing.clear();
        if (readerChanged) {
          reactions.reset();
        }
      },
      onConnected: () => {
        actions.forgetWorkspace();
        untracked(syncTarget);
        // Other sessions read it in `hydrate`, after their transcript.
        if (isCatalog()) {
          void actions.loadPlatform();
        }
      },
      onSelectedSession: () => untracked(syncTarget),
      onSessionMessage: (payload) => typing.handleMessage(payload),
      onEvent: (event) => {
        if (event.event === "sessions.changed") {
          const { reason } = asNonArrayRecord(event.payload);
          if (reason === "sharing" || reason === "profile-identity") {
            sharing.invalidate(event.payload);
          }
        }
        if (event.event === "sessions.changed" || event.event === "session.message") {
          return;
        }
        if (event.event === "presence") {
          followPresence();
        }
        if (isConversationConfigChange(event)) {
          sharing.invalidate(undefined);
        }
        if (isCatalog() || !event.payload) {
          return;
        }
        // SAFETY: the gateway client validated the frame; these events have one payload type each.
        if (event.event === "session.suggestion") {
          suggestions.handleEvent(event.payload as SessionSuggestionEvent);
        } else if (event.event === "session.typing") {
          typing.handleEvent(event.payload as SessionTypingEvent);
        } else if (event.event === "session.reaction" && isSessionReactionEvent(event.payload)) {
          reactions.handleEvent(event.payload);
        }
      },
    },
    inputsChanged: () => untracked(reactions.sync),
    presentedChanged: (presented) => {
      if (!presented) {
        actions.cancelRename();
      }
    },
    hydrate: () => {
      untracked(reactions.sync);
      void actions.loadPlatform();
    },

    header: header.model,
    headerActions,
    details: details.model,
    mobileActivities: details.mobileActivities,
    worktreePaths: actions.worktreePaths,
    actions,
    menu,
    owners,
    sharing,
    publication,
    composer,
    providerReview,

    forkConversation: actions.fork,
    handleArchiveSessionShortcut: actions.handleArchiveShortcut,
    hasMultipleIdentities,
    suggestions: suggestions.view,
    addCurrentSessionSuggestion: suggestions.add,
    resolveSessionSuggestion: suggestions.resolve,
    closeSessionSuggestion: suggestions.close,
    typingViews: typing.views,
    typingOverflow: typing.overflow,
    sendTypingState: typing.send,
    reactions: reactions.byMessage,
    canReactToCurrentSession: reactions.canReact,
    handleMessageReaction: (messageId, emoji, remove) =>
      void reactions.set(messageId, emoji, remove),
    syncSessionReactions: () => untracked(reactions.sync),
    cacheSessionReactions: reactions.cache,
    sessionMentionInvitationProps: sharing.mentionInvitations,

    usageLimit: createUsageLimit(
      computed(() => ({ sessionKey: host.sessionKey, error: host.chatRunError })),
    ),
    participantApprovalPending: pendingApproval(
      computed(() => {
        sources.row();
        const { selfUser } = sources.gateway();
        return core.presented() && !isCatalog()
          ? currentParticipantSessionApproval(host, resolveChatAgentId(host) ?? "", selfUser?.id)
          : null;
      }),
    ),
  };
}
