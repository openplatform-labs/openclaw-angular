import type { Signal, TemplateRef, Type } from "@angular/core";
import type { SessionCatalogProfileRelation } from "@openclaw/gateway-protocol";
import type { ChatWorkContext } from "@openclaw/gateway-protocol/chat-work-context";
import type { ChatInputRegion } from "@ui/app/chat-input-owner.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import type { BoardProvider } from "@ui/lib/board/provider.ts";
import type { BoardFace } from "@ui/lib/board/settings.ts";
import type { ChatSelectionAnnotation } from "@ui/lib/chat/chat-types.ts";
import type { GatewaySpeechPlayback } from "@ui/lib/speech-playback.ts";
import type { ChatPaneElement } from "@ui/pages/chat/chat-pane-elements.ts";
import type { PaneSessionChangeOptions } from "@ui/pages/chat/chat-pane-shared.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { ChatRunUiStatus } from "@ui/pages/chat/run-lifecycle.ts";
import type { ChatMessageCache } from "@ui/pages/chat/session-message-cache.ts";
import type { PrefetchedChatHistory } from "@ui/pages/chat/session-prefetch-history.ts";
import type { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";

/** In place of the JSX members of the source types: for NgTemplateOutlet or NgComponentOutlet. */
export type PaneView =
  | TemplateRef<unknown>
  | { readonly component: Type<unknown>; readonly inputs?: Readonly<Record<string, unknown>> };

export type ChatPaneViewport = {
  readonly narrow?: boolean;
  /** The phone layout: the shell and the pane share one header. */
  readonly mergedChrome?: boolean;
  readonly onOpenSplitView?: () => void;
  readonly navDrawerOpen?: boolean;
  readonly gatewayStatus?: GatewayStatusProps | null;
};

/**
 * Inputs of the pane. U07 declares them; the chat page (U06), the home dock and the subagent reader
 * bind them. Required members have the default that is noted; the others default to undefined.
 *
 * Source: chat-pane-inputs.ts and the fields of the same name in chat-pane-state-owner.ts. All 35
 * are here. Changed: `subagentReader` has no `component`, since the pane can load its own header.
 */
export interface ChatPaneInputs {
  /** "single". Names the split pane; retained sessions of one split pane share it. */
  readonly paneId: string;
  /** "single". Unique per mounted pane: keys composer, thread and element state. */
  readonly presentationId: string;
  readonly paneLabel?: string;
  /** "". A session key, an unresolved route key or a catalog key. */
  readonly sessionKey: string;
  /** Set for a pane that is fixed to one agent. */
  readonly agentId?: string;
  readonly catalogProfileRelation?: SessionCatalogProfileRelation;
  /** "page" */
  readonly inputRegion: ChatInputRegion;
  /** false. No header and no board: dock and subagent reader. */
  readonly compact: boolean;
  readonly subagentReader?: { readonly onBack: () => void };
  readonly viewport?: ChatPaneViewport;
  /** false */
  readonly onboarding: boolean;

  /** false. Selected in its page. Whether it owns the composer: PaneCore.active. */
  readonly active: boolean;
  /** true. False for a retained session: reads stop, the state stays. */
  readonly presented: boolean;
  /** true. False while another surface covers the pane. */
  readonly visuallyPresented: boolean;

  /** false. The route is known, its transcript is not. */
  readonly routeLoadingSkeleton: boolean;
  /** false. Sending waits until the route has its final session. */
  readonly routeResolutionPending: boolean;
  readonly routeFace?: BoardFace;
  readonly routeMessageId?: string;
  /** false */
  readonly dashboardExpanded: boolean;
  readonly draft?: string;
  /** false */
  readonly focusComposer: boolean;
  /** false. Takes over the text that was typed before the application was loaded. */
  readonly ownsRouteComposer: boolean;

  readonly workContext?: ChatWorkContext;
  readonly workContextAttachment?: ChatWorkContext & { focusComposer?: boolean };
  readonly mcpAppLaunch?: McpAppOpenDetail;
  /** Shared by the panes of one page. */
  readonly chatMessagesBySession?: ChatMessageCache;
  readonly sessionSnapshotStore?: SessionSnapshotStore;
  /** Replaces the board provider of the gateway. */
  readonly boardProvider?: BoardProvider;

  readonly onFaceChange?: (paneId: string, sessionKey: string, face: BoardFace) => void;
  readonly onFocusPane?: (paneId: string, intent?: "review-edit") => void;
  /** False means that the page refused. */
  readonly onPaneSessionChange?: (
    paneId: string,
    nextSessionKey: string,
    options?: PaneSessionChangeOptions,
  ) => boolean | void;
  readonly onSessionDeleted?: (
    paneId: string,
    sessionKey: string,
    replacementSessionKey: string,
    preserveDraft?: boolean,
  ) => void;
  readonly onSplitDown?: (paneId: string) => void;
  readonly onSplitRight?: (paneId: string) => void;
  readonly onClosePane?: (paneId: string) => void;
}

/** The three that code outside the pane also writes; PaneCore has the values that apply. */
type ChatPanePresentationInput = "active" | "presented" | "visuallyPresented";

export type ChatPaneInputSignals = {
  readonly [Key in Exclude<keyof ChatPaneInputs, ChatPanePresentationInput>]-?: Signal<
    ChatPaneInputs[Key]
  >;
};

/** What one round of inputs changed. Source: ChatPaneInputChanges in chat-pane-state-owner.ts. */
export type ChatPaneInputChanges = Readonly<
  Record<
    | "catalogProfileRelation"
    | "sessionKey"
    | "inputRegion"
    | "draft"
    | "focusComposer"
    | "routeResolutionPending",
    boolean
  >
>;

/** Null while disconnected. Source: projectRunActivity in chat-state-controller.ts. */
export type ChatPaneRunActivity = {
  readonly client: ChatPageHost["client"];
  readonly agentId: string;
  readonly working: boolean;
  /** Set while the result of the last run is shown. */
  readonly completion: ChatRunUiStatus | null | undefined;
};

/**
 * What a mounted pane offers. Members are plain getters, not signals: the readers are neutral
 * modules of ui/src that read them when one of the DOM events below arrives.
 *
 * Source: PaneMethods and ChatPaneElement in chat-pane.tsx. All 8 methods and 11 fields are here.
 */
export interface ChatPaneHandle {
  adoptPrefetchedHistory(history: PrefetchedChatHistory, requestedCursor?: string): void;
  /** Saves the draft before the page drops a retained session. */
  prepareForEviction(): void;
  discardStagedAttachments(): void;
  resumeStagedAttachments(): void;
  /** Reads PanePanels.captureNavigationFace. */
  captureNavigationFace(): BoardFace | undefined;
  /** False when the pane is not active or its composer cannot take focus. */
  focusComposerInput(): boolean;
  stageSelectionComment(annotation: ChatSelectionAnnotation): boolean;
  /** Does nothing unless the pane is active, visible and connected without a running talk. */
  startRealtimeTalk(playback: GatewaySpeechPlayback): void;

  readonly transcriptLoading: boolean;
  readonly transcriptReady: boolean;
  readonly historyRecovering: boolean;
  readonly conversationPresented: boolean;
  readonly hasQueuedMessageEdit: boolean;
  readonly runActivity: ChatPaneRunActivity | null;
  readonly composerReady: boolean;
  readonly composerElement: HTMLTextAreaElement | null;
  /** The first transcript and the stored draft are in place. */
  readonly composerRestored: Promise<void>;
  readonly headerElement: HTMLElement | null;
  /** The last change of an input is on screen. */
  readonly updateComplete: Promise<unknown>;
}

/**
 * The host element of a pane, which is what the chat page works with. The page modules of ui/src
 * (retained sessions, close focus, drop indicator, prefetch) run unchanged and find panes through
 * `chatPanesWithin(root)`. For that the pane component must:
 *
 * - have the selector CHAT_PANE_TAG, because they also use `closest("openclaw-chat-pane")`;
 * - define these members on its host element and pass that element to `registerChatPane`
 *   (@ui/pages/chat/chat-pane-elements.ts) until it is destroyed;
 * - accept writes to `presented` and `visuallyPresented`, which the page makes without a binding,
 *   and react to them at once. An Angular `input()` cannot do that alone;
 * - leave the classes `chat-pane-cache__pane--visible` and `--active`, `inert`, `aria-hidden` and
 *   `data-mcp-app-owner-key` of the element to the page.
 *
 * The page listens for CHAT_ROUTE_READY_EVENT, CHAT_TRANSCRIPT_LOADING_CHANGED_EVENT,
 * CHAT_PANE_LIFECYCLE_CHANGED_EVENT, CHAT_HISTORY_RECOVERY_CHANGED_EVENT and
 * CHAT_RUN_ACTIVITY_CHANGED_EVENT (@ui/pages/chat/chat-history-events.ts), and for
 * "openclaw:queued-edit-retention-change". A pane without a session is not a pane: the page marks
 * that element with `data-unbound-pane-id` and registers it with `registerUnboundPane`.
 */
export type ChatPaneHostElement = ChatPaneElement &
  ChatPaneHandle &
  Pick<ChatPaneInputs, "paneId" | "sessionKey" | "routeFace" | "workContextAttachment"> &
  Record<ChatPanePresentationInput, boolean>;

export const CHAT_PANE_TAG = "openclaw-chat-pane";
