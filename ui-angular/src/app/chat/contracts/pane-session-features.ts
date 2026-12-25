import { InjectionToken, type Signal } from "@angular/core";
import type {
  MessageReactionSummary,
  SessionMembersListEvidenceResult,
  SessionSharingRole,
  SessionSuggestion,
  SessionSuggestionResolution,
} from "@openclaw/gateway-protocol";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationPlacementStartupStatus } from "@ui/app/session-placement-startup.ts";
import type { SessionDisplayPullRequest } from "@ui/lib/session-pull-request-presentation.ts";
import type { ChatCommandDispatchResult } from "@ui/pages/chat/chat-commands.ts";
import type {
  ChatTypingActorView,
  ChatTypingOverflow,
} from "@ui/pages/chat/chat-typing-presence.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { ChatPaneHeaderAction } from "@ui/pages/chat/components/chat-pane-header.types.ts";
import type {
  PaneCore,
  PaneDetailsProps,
  PaneFeature,
  PaneLiveHooks,
  PaneRunStop,
} from "./pane-core";
import type { PanePanels } from "./pane-panels";

/** Source: ChatSessionSharingState in components/chat-session-sharing-shared.tsx. */
export type PaneSharingState = {
  readonly loading: boolean;
  readonly sessionId?: string;
  readonly read?: Promise<void>;
  readonly result?: SessionMembersListEvidenceResult;
  readonly publicUrl?: string;
  readonly error?: string;
};

/** Source: sessionSuggestionChatProps. */
export type PaneSuggestions = {
  /** Without rows that are being resolved. Empty for a user who is alone in the session. */
  readonly rows: readonly SessionSuggestion[];
  /** Rows that were resolved while on screen; false once the reader closed the outcome. */
  readonly liveResolutions: ReadonlyMap<string, boolean>;
  readonly role: SessionSharingRole | undefined;
  readonly busy: ReadonlyMap<string, { readonly hideRow: boolean }>;
  readonly archived: boolean;
  readonly canResolve: boolean;
  /** The reader's own suggestion is being sent. Source: `collaboration.addOperation`. */
  readonly adding: boolean;
};

/**
 * What identifies the header. U08 extends this type in its own folder with menus, people, sharing,
 * placement and dashboard controls, and with the actions of the view.
 */
export interface PaneHeaderModel {
  readonly title: string;
  /** Left out where the row of the session says it. */
  readonly titlePending: boolean | undefined;
  readonly session: GatewaySessionRow | undefined;
  readonly catalog: boolean;
  readonly incognito: boolean;
  readonly archived: boolean;
  /** The title is being edited. */
  readonly editing: boolean;
  readonly renameValue: string;
  readonly renameDisabledReason: string | undefined;
  readonly parentSession: { readonly key: string; readonly title: string } | null;
  readonly workspaceRoot: string | null;
  readonly workspaceLabel: string | null;
  readonly branch: string | null;
  readonly branchSwitchDisabledReason: string | null;
  readonly platform: string | null;
  readonly canReveal: boolean;
  readonly copiedAction: ChatPaneHeaderAction | null;
  readonly runStop: PaneRunStop | undefined;
}

/** Machine of the session. Source: ChatPanePlacementProps in components/chat-pane-placement.tsx. */
export type PanePlacementControl = {
  readonly machineName?: string;
  readonly session: GatewaySessionRow | undefined;
  readonly placementStartupStatus?: Pick<
    ApplicationPlacementStartupStatus,
    "phase" | "targetKind"
  > | null;
  readonly placementMoving?: boolean;
  readonly placementRestarting?: boolean;
  readonly placementMoveDisabledReason?: string;
  readonly placementReclaimDisabledReason?: string;
  readonly placementRecoveryDisabledReason?: string;
  readonly onPlacementMove?: () => void;
  readonly onPlacementReclaim?: () => void;
  readonly onPlacementRecover?: () => void;
};

/** The session details. U08 extends it with the bindings of the phone pages. */
export interface PaneDetailsModel {
  readonly props: PaneDetailsProps & {
    readonly outputs?: Omit<
      NonNullable<ChatDetailsProps["outputs"]>,
      "renderArtifactIcon" | "renderViewAllIcon"
    >;
    readonly sharing?: PaneSharingState;
    readonly environment?: Omit<NonNullable<ChatDetailsProps["environment"]>, "placement"> & {
      readonly placement?: PanePlacementControl;
    };
  };
  /** The conversation is still being restored: show placeholders. */
  readonly contentPending: boolean;
  /** Load on request only, through PaneCore.requestSessionDetails. */
  readonly deferDiscovery: boolean;
}

/** What the composer of the phone layout opens. Source: mobileChatActivities. */
export type PaneMobileActivities = {
  onOpenGoal(source?: HTMLElement): void;
  onOpenSubagents(): void;
  onOpenProgress(source?: HTMLElement): void;
  onOpenPullRequest(request: SessionDisplayPullRequest): void;
  readonly publication:
    { readonly eligible: boolean; onOpen(source?: HTMLElement): void } | undefined;
};

/**
 * Header, session actions, sharing, suggestions, typing and reactions of one pane. U08 implements
 * it from PaneCore and PanePanels. U07 uses it; U09 does not.
 *
 * Covers "U07 uses from U08" in section 6 of chat-core.md. Names are those of the source unless a
 * note says otherwise.
 *
 * Replaced by view models: renderPaneHeader and configureHeaderPanelPresentation by `header`,
 * renderHeaderDetails by `details`.
 *
 * In PaneCore: captureConnectionScope, isConnectionScopeCurrent, ownsHeaderOutcomeScope,
 * publishHeaderError, resolveHeaderSessionTitle.
 * In PanePanels: headerDetailsRef, processesOpener, returnToProcessDetails.
 *
 * Also in U08: the panel toggle events, which mountPanelActions in U07 set up. U08 registers them
 * with PanePanels.registerPanelToggles. The other half of that function is in PanePanels.
 *
 * U07 called the following at fixed moments. U08 now does it in the hook that is named, and the
 * members stay private:
 * - resetSessionSuggestions, clearTypingActors, resetSessionReactions (if `readerChanged`):
 *   `onConnectionChanged`, and when the pane is destroyed
 * - syncSessionSuggestionTarget: `onSelectedSession` and `onConnected`
 * - loadHeaderPlatform: `hydrate`; `onConnected` for a catalog session, which has no hydration
 * - handleSessionSuggestionEvent, handleSessionReactionEvent, handleSessionTypingEvent,
 *   invalidateSessionSharing, pruneTypingActors, refreshSessionSuggestions: `onEvent`
 *   (chat-pane-lifecycle.ts:500-548; `presence` of the core is already the new one)
 * - clearTypingActorForSessionMessage: `onSessionMessage`
 * - cancelHeaderRename: `presentedChanged(false)`, and when the gateway no longer allows
 *   sessions.patch (chat-pane-context.ts:350-363), for which U08 watches the gateway itself
 */
export interface PaneSessionFeatures extends PaneFeature {
  readonly hooks: PaneLiveHooks<
    "onConnectionChanged" | "onConnected" | "onSelectedSession" | "onSessionMessage" | "onEvent"
  >;

  /** Null for a compact pane and the subagent reader. */
  readonly header: Signal<PaneHeaderModel | null>;
  /** Null for catalog sessions and compact panes. */
  readonly details: Signal<PaneDetailsModel | null>;
  /** The core shows them on the phone layout and in the home dock. */
  readonly mobileActivities: Signal<PaneMobileActivities>;
  /** Source: `headerPresentation.worktreePaths`, by worktree id. */
  readonly worktreePaths: Signal<
    ReadonlyMap<string, { readonly loading?: boolean; readonly path?: string | null }>
  >;

  /** For the /fork command. */
  forkConversation(title?: string): Promise<ChatCommandDispatchResult>;
  /** True when the key is the shortcut, even if the session cannot be archived. */
  handleArchiveSessionShortcut(event: KeyboardEvent): boolean;

  /** Another person is connected. Suggestions and typing exist only then. */
  readonly hasMultipleIdentities: Signal<boolean>;
  readonly suggestions: Signal<PaneSuggestions>;
  /** Sends the composer draft as a suggestion. */
  addCurrentSessionSuggestion(): Promise<void>;
  /** `beforeHide` runs before the row goes, so that the focus can move to the composer. */
  resolveSessionSuggestion(
    suggestion: SessionSuggestion,
    resolution: SessionSuggestionResolution,
    beforeHide?: (composer: HTMLTextAreaElement | null) => void,
  ): Promise<void>;
  closeSessionSuggestion(id: string): void;

  readonly typingViews: Signal<readonly ChatTypingActorView[]>;
  readonly typingOverflow: Signal<ChatTypingOverflow | undefined>;
  sendTypingState(typing: boolean, preview?: string, cursor?: number): void;

  /** By message id. */
  readonly reactions: Signal<ReadonlyMap<string, MessageReactionSummary[]>>;
  readonly canReactToCurrentSession: Signal<boolean>;
  /** Shown at once, taken back if the gateway refuses. */
  handleMessageReaction(messageId: string, emoji: string, remove: boolean): void;
  /** After a cached or stored transcript was shown. `hydrate` and `inputsChanged` include it. */
  syncSessionReactions(): void;
  /** After a new snapshot was cached, which does not have the reactions. */
  cacheSessionReactions(): void;

  /** Whom the mention menu may invite. */
  readonly sessionMentionInvitationProps: Signal<{
    readonly inviteAccessAvailable: boolean;
    readonly inviteNew: boolean;
    readonly members: SessionMembersListEvidenceResult["members"] | undefined;
  }>;
}

/** U08 exports a function of this type. U07 calls it after CreatePanePanels. */
export type CreatePaneSessionFeatures = (core: PaneCore, panels: PanePanels) => PaneSessionFeatures;

export const PANE_SESSION_FEATURES = new InjectionToken<PaneSessionFeatures>("PaneSessionFeatures");
