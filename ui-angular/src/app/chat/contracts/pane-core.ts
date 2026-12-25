import { InjectionToken, type Signal } from "@angular/core";
import type { ControlUiSessionPullRequestSnapshot } from "@openclaw-src/gateway/control-ui-contract.js";
import type { ProgressCard, SessionCatalogSession } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { PresencePayload } from "@ui/app/user-profile.ts";
import type { DesktopTarget } from "@ui/components/desktop/desktop-source.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import type { SlashCommandDef } from "@ui/lib/chat/commands.ts";
import type { SessionDisplayPullRequest } from "@ui/lib/session-pull-request-presentation.ts";
import type { sessionPullRequestsForGateway } from "@ui/lib/session-pull-requests.ts";
import type { SessionRowObservation } from "@ui/lib/sessions/session-capability.ts";
import type { resolveUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import type { projectDetailsOutputs } from "@ui/pages/chat/chat-details-outputs-binding.ts";
import type { ChatAttachmentGatewayOwner } from "@ui/pages/chat/chat-pane-attachment-handoff.ts";
import type { ChatPaneConnectionScope } from "@ui/pages/chat/chat-pane-shared.ts";
import type { ChatSessionStateSnapshot } from "@ui/pages/chat/chat-session-state-snapshot.ts";
import type { SubagentRoster } from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { ChatTranscriptMetadata } from "@ui/pages/chat/chat-transcript-metadata.ts";
import type { HumanMentionAccess } from "@ui/pages/chat/components/chat-composer-mention-menu-state.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import type { resolveChatSnapshotKey } from "@ui/pages/chat/session-message-cache.ts";
import type { ChatComposerState } from "../../pages/chat/composer-state";
import type { ChatLiveEvents, ChatLiveHooks } from "../../pages/chat/live-events";
import type { ChatRunEngine } from "../../pages/chat/run-engine";
import type { SessionPlacementPresentation } from "../../pages/sessions/state/operations/placement-picker";
import type { ChatPaneInputChanges, ChatPaneInputSignals } from "./chat-pane";

export type { ChatPaneConnectionScope } from "@ui/pages/chat/chat-pane-shared.ts";

export type PaneConversation = ReturnType<typeof resolveUiConversationIdentity>;

/** The progress card that the details show. Source: chat-pane-retained-presentation.ts:39. */
export type PaneProgressCard = {
  readonly card: ProgressCard;
  /** Tells apart two cards that have the same revision. */
  readonly identity: string;
  readonly lifetime: object | undefined;
  readonly sessionKey: string;
  readonly sessionId: string | null | undefined;
  readonly agentId: string | undefined;
};

/** Moving a session to another machine. Source: the placement keys of `headerPresentation`. */
export interface PanePlacement {
  /** Key of the session whose move, reclaim or restart is running. */
  readonly movingKey: Signal<string | null>;
  readonly reclaimingKey: Signal<string | null>;
  readonly restartingKey: Signal<string | null>;
  /** Source: changeHeaderPlacement. Reports its own errors. */
  change(
    row: GatewaySessionRow,
    mode: "move" | "recover" | "reclaim",
    presentation?: SessionPlacementPresentation,
    machineName?: string,
  ): Promise<void>;
}

/** A run stop that a control in the header offers. `target` changes when the run does. */
export type PaneRunStop = { readonly target: string; readonly onAbort: () => void };

type UntypedDetails =
  | keyof SubagentRoster
  | "selectedSession"
  | "userId"
  | "onOpenSubagent"
  | "onOpenSubagents"
  | "personActivity"
  | "onScrollPortRef"
  | "sharing"
  | "environment"
  | "outputs"
  | "onDismissPullRequest";

/**
 * ChatDetailsProps of ui/src. Members whose source type is `any` here, because it lives in a .tsx
 * file, have it written out. `sharing`, `environment` and `outputs` come with
 * PaneSessionFeatures.details. Left out: onScrollPortRef, which the view handles itself.
 */
export type PaneDetailsProps = Omit<ChatDetailsProps, UntypedDetails> &
  Readonly<SubagentRoster> & {
    readonly selectedSession: GatewaySessionRow | undefined;
    readonly userId?: string | null;
    readonly onOpenSubagent?: (sessionKey: string) => void;
    readonly onOpenSubagents?: (focus?: boolean) => void;
    readonly personActivity?: PersonActivityRouting;
    readonly onDismissPullRequest?: (
      pullRequest: Pick<SessionDisplayPullRequest, "owner" | "repo" | "number">,
    ) => void;
  };

/**
 * The hooks of the live events that a feature object handles. The core runs its own part of a hook
 * first, then the panels, then the session features, all in the same call. The defaults that
 * chat-pane-lifecycle.ts:496 applies stay in the core: it updates `presence` before `onEvent`.
 */
export type PaneLiveHooks<Name extends keyof ChatLiveHooks> = Required<Pick<ChatLiveHooks, Name>>;

/** What the core calls on both feature objects. They clean up through DestroyRef, not a method. */
export interface PaneFeature {
  /** After the core applied changed inputs. Source: the end of synchronizeInputs. */
  inputsChanged(changes: ChatPaneInputChanges): void;
  /** In the same call that changes PaneCore.presented. Source: presentedChanged. */
  presentedChanged(presented: boolean): void;
  /**
   * The first transcript is on screen and the pane is visible: start the reads that waited for it.
   * Source: scheduleHydration in chat-pane-session.ts:313.
   */
  hydrate(): void;
}

/**
 * The pane as U08 (session features) and U09 (panels) see it. U07 implements it. One object per
 * mounted pane, created in its injection context, valid until that is destroyed.
 *
 * It covers what section 6 of chat-core.md lists as "U08 uses from U07" and "U09 uses from U07",
 * and the constructor fields `context` and `element`, which that list omits. A member has its
 * source name unless a note says otherwise. Getters became signals, and `state` is `host`.
 *
 * Moved here from U08, since all three units call them and they need only the core:
 * captureConnectionScope, isConnectionScopeCurrent, ownsHeaderOutcomeScope, publishHeaderError
 * and resolveHeaderSessionTitle (`title`). So U09 needs nothing from U08.
 *
 * Left out, because the existing engines have them:
 * - displayedParentSession: `live.parentSession`
 * - sessionParticipationTracker: `run.participationBlocked`
 * - switchToBranch: `run.switchBranch`
 * - chatState (U09 only used attachmentInputProps().onAttachmentsChange): `composer.setAttachments`
 *
 * Left out, because one side alone needs them. That side keeps them private:
 * - U08: headerRenameInitialValue, headerCopiedTimer, sessionSharingHydrationTargets, typingActors,
 *   typingTimers, sessionSuggestionTargetSignature, sessionSuggestionsRequestVersion,
 *   sessionSuggestionsRefreshPromise, sessionSuggestionsRefreshQueued,
 *   sessionSuggestionsRefreshVersion; also `collaboration` and, without the placement keys,
 *   `headerPresentation`. What the core reads of these two is in PaneSessionFeatures
 * - U09: boardProviderLease, observedBoardPresence, dashboardPresentationActivation,
 *   sessionDiscussion, sessionDiscussionProbes, `swarm`, and projectChildRoster, which is
 *   `PanePanels.childRoster`
 * - boardProviderLifecycleConnected: true between creation and destruction, so `alive()` says it
 */
export interface PaneCore {
  readonly context: ApplicationContext;
  /** The openclaw-chat-pane element. */
  readonly element: HTMLElement;
  /**
   * The state object that the neutral modules of ui/src share (source: `state`). It exists for the
   * whole life of the pane, so the source's checks for a missing state fall away; `alive()`
   * replaces the check for a pane that was destroyed during an await.
   *
   * Fields that chat-state-page.ts and the engines track (sessionKey, connected, client, hello,
   * agentsList, sidebarLayout, sidebarContent, settings, chatSending ...) work in a computed.
   * For others, such as chatMessage and chatAttachments, read the signals of `composer`.
   * Two fields are `any`, since their source types live in .tsx files: annotate what you read from
   * `chatRunStatus` (ChatRunUiStatus) and `inlineCommandPresentation`.
   */
  readonly host: ChatPageHost;
  /** `inputs.sessionKey` is the key of the route, `host.sessionKey` the resolved one. */
  readonly inputs: ChatPaneInputSignals;

  readonly run: ChatRunEngine;
  readonly live: ChatLiveEvents;
  readonly composer: ChatComposerState;

  /** Source: isConnected. False once the pane is destroyed. */
  alive(): boolean;
  /** Selected, and its region (page or dock) owns the chat input. */
  readonly active: Signal<boolean>;
  readonly presented: Signal<boolean>;
  readonly visuallyPresented: Signal<boolean>;
  /** `inputs.viewport().mergedChrome` */
  readonly mergedChrome: Signal<boolean>;
  /** Infinity until it is measured. */
  readonly paneWidth: Signal<number>;
  readonly composerShell: Signal<HTMLElement | null>;
  /** For the element that shows the header. Returns the function that takes it back. */
  registerHeaderElement(element: HTMLElement): () => void;
  /** Resolves after the next render; false when the pane was destroyed before. */
  awaitDomCommit(): Promise<boolean>;

  /** Null until the connection has started for this pane. */
  readonly connectedClient: Signal<GatewayBrowserClient | null>;
  /** Grows with every lost or replaced connection. */
  readonly connectionGeneration: Signal<number>;
  /** Null while there is no usable connection. Capture before a request, check after each await. */
  captureConnectionScope(): ChatPaneConnectionScope | null;
  isConnectionScopeCurrent(
    scope: Pick<ChatPaneConnectionScope, "context" | "state" | "client" | "generation">,
  ): boolean;
  /** Changes with the connection and with `presented`: who may still report an outcome. */
  readonly headerOutcomeOwner: Signal<string>;
  ownsHeaderOutcome(owner: string): boolean;
  /** Also requires the connection of the scope. */
  ownsHeaderOutcomeScope(scope: ChatPaneConnectionScope): boolean;
  /**
   * Shows an error in the pane, if `owner` (default: now) still owns outcomes. `expected` is for a
   * refusal, which has no technical detail.
   */
  publishHeaderError(
    error: unknown,
    owner?: string,
    expected?: boolean,
    dashboardDefault?: string,
  ): void;
  /**
   * Aborted when the session or connection of a header action is gone, or the pane is hidden.
   * Source: headerSessionMutationAbortController. Read it when the action starts.
   */
  mutationSignal(): AbortSignal;
  /** The same for open drafts, such as a new group. Source: headerSessionDraftAbortController. */
  draftSignal(): AbortSignal;

  /** Source: resolveHeaderSessionTitle, for the selected row. "" while it is unknown. */
  readonly title: Signal<string>;
  /** The conversation to read from; undefined while its agent is unknown. */
  readonly resolveChatReadTarget: Signal<PaneConversation | undefined>;
  /** The reported row, with `hasObserved`. Null while no observation belongs to this session. */
  readonly resourceSessionObservation: Signal<SessionRowObservation | null>;
  /** Source: isCurrentSessionArchived. Includes an archive that is still being saved. */
  readonly archived: Signal<boolean>;
  /** Source: transcriptSessionProps, for the selected row. */
  readonly transcriptSession: Signal<{
    readonly selectedSession: GatewaySessionRow | undefined;
    readonly skillCommands?: readonly SlashCommandDef[];
    readonly transcriptMetadata?: ChatTranscriptMetadata;
  }>;
  /** Source: `history.catalogSession`. Set while the pane shows a session of an agent's catalog. */
  readonly catalogSession: Signal<SessionCatalogSession | null>;
  /** Who is connected. Source: `presence.snapshot`. */
  readonly presence: Signal<PresencePayload | undefined>;

  /** False when the cache was written for another connection than the one shown. */
  ownsChatSnapshot(target: Parameters<typeof resolveChatSnapshotKey>[1]): boolean;
  readonly cachedSessionState: Signal<ChatSessionStateSnapshot | undefined>;
  /** Nothing newer than `cachedSessionState` has arrived. */
  readonly cachedSessionStatePending: Signal<boolean>;
  cacheSessionState(patch?: Partial<ChatSessionStateSnapshot>): void;

  /** The first transcript is not on screen yet, so secondary reads wait. */
  readonly transcriptHydrationPending: Signal<boolean>;
  /** A reply is being restored after a reconnect, so the details load only on request. */
  readonly sessionDetailsDeferred: Signal<boolean>;
  requestSessionDetails(): void;

  readonly placement: PanePlacement;
  /** The mention menu of the composer. Undefined while no composer is shown. */
  readonly getHumanMentionAccess: Signal<HumanMentionAccess | undefined>;

  /** Pull requests of the session. `snapshot` is `store.get(key)`, and follows it. */
  readonly repository: Signal<{
    readonly target: {
      readonly store: ReturnType<typeof sessionPullRequestsForGateway>;
      readonly key: string;
    } | null;
    readonly snapshot: ControlUiSessionPullRequestSnapshot | undefined;
    readonly dismissedIds: ReadonlySet<string>;
  }>;
  readonly visibleDetailsPullRequests: Signal<readonly SessionDisplayPullRequest[]>;
  readonly detailsProgressCardPresentation: Signal<PaneProgressCard | null>;
  readonly detailsProgressCardInitialLoading: Signal<boolean>;
  readonly detailsProgressCardError: Signal<"unavailable" | "access-denied" | undefined>;
  readonly showTaskProgress: Signal<boolean>;
  /** Source: captureDetailsOutputs. Files and dashboard of the session. */
  readonly detailsOutputs: Signal<ReturnType<typeof projectDetailsOutputs>>;
  /** Source: the paneChatProps and detailsActions arguments of renderHeaderDetails. */
  readonly details: Signal<PaneDetailsProps>;
  /** Source: the subagentStop argument of renderHeaderDetails and renderPaneHeader. */
  readonly runStop: Signal<PaneRunStop | undefined>;

  /** The gateway client that owns the uploads of the composer. */
  readonly stagedAttachmentGatewayOwner: Signal<ChatAttachmentGatewayOwner>;
  /** For the desktop panel. Source: chat-pane-layout-render.ts:300. */
  readonly desktopTarget: Signal<DesktopTarget>;
  /** Scrolls to a message from another panel. Undefined where replies cannot be opened. */
  readonly openMessage: Signal<((messageId: string) => void) | undefined>;
}

/** Provided by the pane component, so views below it can inject the pane they belong to. */
export const PANE_CORE = new InjectionToken<PaneCore>("PaneCore");
