import { computed, effect, untracked, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { canSuggestInSession, hasOperatorWriteAccess } from "@ui/app/operator-access.ts";
import {
  readPresenceEntries,
  resolveCurrentSelfUser,
  sameSelfUser,
  type AuthenticatedUser,
  type PresencePayload,
} from "@ui/app/user-profile.ts";
import { t } from "@ui/i18n/index.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { isChatControlCommand, isModelIndependentChatCommand } from "@ui/lib/chat/commands.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { hasSessionPresenceViewers } from "@ui/lib/presence-users.ts";
import { resolveStoredUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import { createChatPanePendingInputControls } from "@ui/pages/chat/chat-pane-session-controls.ts";
import { chatSubmitState, resolveChatPaneFollowUpMode } from "@ui/pages/chat/chat-pane-state.ts";
import { chatSendPendingReason } from "@ui/pages/chat/chat-send-support.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import type { ComposerDictationRecoveryTarget } from "@ui/pages/chat/composer-dictation-recovery.ts";
import { isIncognitoComposerScope } from "@ui/pages/chat/composer-persistence-state.ts";
import type { PaneSessionFeatures } from "../../../chat/contracts/pane-session-features";
import { storeSignal } from "../../../core/state/store-signal";
import type { ChatSessionFeatures } from "../session-features";
import type { PaneCatalog } from "./pane-catalog";
import type { PaneConnection } from "./pane-connection";
import type { PaneSessionCreation } from "./pane-session-creation";
import type { PaneSessionFacts } from "./pane-session-facts";
import type { PaneState } from "./pane-state";

registerChatSessionEnglish();

/** Source: `composerAvailability` in chat-pane-render.ts. */
export type PaneComposerAvailability = ReturnType<typeof chatSubmitState> & {
  readonly canCompose: boolean;
  readonly canSend: boolean;
  /** Only commands that need no model can be sent. */
  readonly modelRequiredReason: string | null | undefined;
  readonly disabledReason: string | null;
  /** The reason passes, and may be longer than a line. */
  readonly disabledReasonExpandable: boolean;
  readonly disabledReasonTone: "info" | "danger";
  readonly disabledReasonBusy: boolean;
  readonly disabledBanner:
    | ReturnType<PaneSessionCreation["disabledBanner"]>
    | ReturnType<ChatSessionFeatures["composer"]["placement"]>["disabledBanner"]
    | ReturnType<ChatSessionFeatures["composer"]["modelSetup"]>["modelUnavailableBanner"];
};

export interface PaneComposerAccess {
  readonly availability: Signal<PaneComposerAvailability>;
  /** The composer accepts what is in it now. For the send engine. */
  canSubmit(): boolean;
  /** Not a catalog session, and not a reader who may only suggest. */
  readonly nativeConversation: Signal<boolean>;
  /** The draft goes to the owner of the session as a suggestion. */
  readonly suggestionViewer: Signal<boolean>;
  /** Includes what the cache says until the gateway reports the session. */
  readonly archived: Signal<boolean>;
  /** Something replaces the composer because of the session itself. */
  readonly sessionDisabled: Signal<boolean>;
  /** The conversation takes messages, whatever the connection does. */
  readonly available: Signal<boolean>;
  readonly pendingControls: Signal<ReturnType<typeof createChatPanePendingInputControls>>;
  readonly followUpMode: Signal<ReturnType<typeof resolveChatPaneFollowUpMode>>;
  readonly canWriteProgressCard: Signal<boolean>;
  readonly typingEnabled: Signal<boolean>;
  /** Keeps a recording that ends after the pane was hidden or reloaded. */
  readonly dictationRecovery: Signal<ComposerDictationRecoveryTarget | undefined>;
  readonly selfUser: Signal<AuthenticatedUser | null>;
  /** The profile of the reader. Null for a shared account. */
  readonly selfProfileId: Signal<string | null>;
}

/** Whether and how the composer can be used. Port of that part of ui/src chat-pane-render.ts. */
export function createPaneComposerAccess(options: {
  context: ApplicationContext;
  state: PaneState;
  facts: PaneSessionFacts;
  connection: PaneConnection;
  catalog: PaneCatalog;
  creation: PaneSessionCreation;
  presence: Signal<PresencePayload | undefined>;
  routeResolutionPending: Signal<boolean>;
  features: Pick<PaneSessionFeatures, "hasMultipleIdentities"> &
    Pick<ChatSessionFeatures, "composer">;
}): PaneComposerAccess {
  const { context, facts, connection, catalog, creation, presence, features } = options;
  const { host, run, composer, outbox, active, presented, alive } = options.state;
  const { gateway, row } = facts;
  const runtimeConfig = storeSignal(context.runtimeConfig, () => context.runtimeConfig.state);
  const placementStartup = storeSignal(context.placementStartup, () => undefined);
  const settings = features.composer;

  const cached = computed(() =>
    facts.cachedSessionStatePending() ? facts.cachedSessionState() : undefined,
  );
  const archived = computed(() => cached()?.archived ?? facts.archived());
  const selfUser = computed(
    () => {
      const { selfUser: reported, client } = gateway();
      return resolveCurrentSelfUser({
        snapshotUser:
          reported === undefined
            ? (gatewayPresentationScope(context.gateway).displayUser ?? undefined)
            : reported,
        presenceEntries: readPresenceEntries(presence()),
        presenceInstanceId: client?.instanceId,
      });
    },
    { equal: sameSelfUser },
  );
  const canWrite = computed(() => hasOperatorWriteAccess(gateway().hello?.auth ?? null));
  const suggestionViewer = computed(() =>
    canSuggestInSession(gateway(), row(), {
      multiIdentity: features.hasMultipleIdentities(),
      archived: archived(),
    }),
  );
  const nativeConversation = computed(() => !facts.catalog() && !suggestionViewer());

  const composerAccess = computed(() => {
    const key = catalog.key();
    if (!key) {
      return canWrite() || settings.access().composeScope.allowed || suggestionViewer();
    }
    const route = catalog.route();
    return route?.catalogId === key.catalogId &&
      route.hello === gateway().hello &&
      route.generation === connection.connectionGeneration()
      ? Boolean(route.methods.continue)
      : canWrite();
  });
  const sessionBanner = computed(() =>
    creation.disabledBanner({
      selectedSession: row(),
      archived: archived(),
      unarchiveAccess: settings.access().unarchive,
      unarchivePending: cached()?.unarchiveAllowed === true,
      onModelSetup: settings.modelSetup().modelSetupRequired ? settings.openModelSetup : undefined,
    }),
  );
  const disabledReason = computed(() =>
    nativeConversation()
      ? (row()?.sendDisabledReason ??
        (run.participationBlocked() ? t("chat.sessionSharing.readOnlyNotice") : null))
      : null,
  );
  const available = computed(
    () =>
      !row()?.providerReview &&
      sessionBanner()?.kind !== "composer-replacement" &&
      (facts.catalog()
        ? catalog.history.catalogSession?.canContinue === true
        : !disabledReason() && !archived() && !settings.placement().blocksSend),
  );

  const controlCommand = computed(() => isChatControlCommand(composer.draft()));
  const pendingReason = computed(() => {
    placementStartup();
    outbox.queue();
    run.nonText();
    host.connected;
    return chatSendPendingReason(
      host,
      host.sessionKey,
      context.placementStartup.get(host.sessionKey) !== null,
    );
  });
  // These two also retire a load that belongs to another conversation, so they run untracked,
  // after what they depend on was read.
  const track = () => {
    run.load();
    run.nonText();
    outbox.queue();
    outbox.pendingInputs();
    host.connected;
    host.client;
    host.settings;
  };
  const submitState = computed(() => {
    track();
    controlCommand();
    placementStartup();
    options.routeResolutionPending();
    const unavailable = run.initialHistoryUnavailable();
    const native = nativeConversation();
    const session = row();
    return untracked(() => chatSubmitState(host, unavailable, native, session));
  });
  const pendingControls = computed(() =>
    createChatPanePendingInputControls(settings.access(), cached() ?? row(), {
      nativeConversation: nativeConversation(),
      participationBlocked: run.participationBlocked(),
    }),
  );
  const followUpMode = computed(() => {
    track();
    const session = row();
    const config = runtimeConfig();
    const mode = untracked(() => resolveChatPaneFollowUpMode(host, session, config));
    return host.connected && !pendingControls().canSteerNow && mode === "steer" ? "followup" : mode;
  });
  // The send pipeline of ui/src reads it from the page state.
  effect(() => {
    const mode = followUpMode();
    untracked(() => (host.chatFollowUpMode = mode));
  });

  const availability = computed((): PaneComposerAvailability => {
    const placement = settings.placement();
    const setup = settings.modelSetup();
    const access = composerAccess();
    const enabled = access && available();
    const reason = disabledReason();
    const blockingReason =
      creation.catalogReason()?.text ??
      (access ? null : t("chat.sessionSharing.scopeReadOnlyNotice")) ??
      reason ??
      placement.busyMessage ??
      (placement.state.kind === "failed" && !placement.state.recoveryAction
        ? (placement.failedUnavailableMessage ?? null)
        : null);
    const offlineReason = host.connected ? null : pendingReason();
    return {
      canCompose: enabled,
      canSend: enabled,
      modelRequiredReason: nativeConversation() ? setup.requiredReason : undefined,
      disabledReason: blockingReason ?? offlineReason,
      disabledReasonExpandable: blockingReason === null && offlineReason !== null,
      disabledReasonTone:
        !access ||
        reason ||
        placement.busyMessage ||
        (run.participationBlocked() && !suggestionViewer())
          ? "info"
          : "danger",
      disabledReasonBusy: placement.busyMessage !== null,
      disabledBanner: sessionBanner() ?? placement.disabledBanner ?? setup.modelUnavailableBanner,
      ...submitState(),
    };
  });

  const dictationRecovery = computed(() => {
    const { sessionKey, currentSessionId, client } = host;
    const session = row();
    const sessionId = currentSessionId || session?.sessionId;
    if (
      !nativeConversation() ||
      !sessionId ||
      session?.incognito ||
      archived() ||
      !client?.auth?.recoveryScope ||
      !client.recoveryScopeReady ||
      isGatewayMethodAdvertised(gateway(), "talk.dictation.recovery") !== true ||
      !active() ||
      !presented()
    ) {
      return undefined;
    }
    const scope = resolveStoredUiConversationIdentity(host, sessionKey);
    const eligible = () =>
      untracked(
        () =>
          alive() &&
          active() &&
          presented() &&
          host.sessionKey === sessionKey &&
          (host.currentSessionId || selectedChatSessionRow(host)?.sessionId) === sessionId &&
          !isIncognitoComposerScope(host, scope),
      );
    return eligible()
      ? composer.controller.persistence.dictationRecovery(sessionId, eligible)
      : undefined;
  });

  return {
    availability,
    canSubmit: () =>
      untracked(() => {
        const { canSend, modelRequiredReason } = availability();
        return (
          canSend &&
          (!modelRequiredReason ||
            (host.chatAttachments.length === 0 && isModelIndependentChatCommand(host.chatMessage)))
        );
      }),
    nativeConversation,
    suggestionViewer,
    archived,
    sessionDisabled: computed(() => sessionBanner() !== undefined),
    available,
    pendingControls,
    followUpMode,
    canWriteProgressCard: computed(
      () => host.connected && !run.participationBlocked() && canWrite(),
    ),
    typingEnabled: computed(
      () =>
        features.hasMultipleIdentities() &&
        composerAccess() &&
        !facts.catalog() &&
        isGatewayMethodAdvertised(gateway(), "session.typing") === true &&
        hasSessionPresenceViewers(
          presence(),
          gateway().selfUser,
          gateway().client?.instanceId,
          host.sessionKey,
        ),
    ),
    dictationRecovery,
    selfUser,
    selfProfileId: computed(() => {
      const identity = selfUser()?.identity;
      return identity?.type === "profile" ? identity.id : null;
    }),
  };
}
