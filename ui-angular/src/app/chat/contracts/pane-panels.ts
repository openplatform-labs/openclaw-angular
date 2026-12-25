import { InjectionToken, type Signal } from "@angular/core";
import type { BoardWidgetPageMenu } from "@ui/components/board/board-widget-cell-options.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import type { SessionPanelToggleSlot } from "@ui/components/session-panel-toggle-buffer.ts";
import type { BoardFace } from "@ui/lib/board/settings.ts";
import type { BoardSnapshot } from "@ui/lib/board/types.ts";
import type { ChatAttachment } from "@ui/lib/chat/chat-types.ts";
import type { ChatMobileHost, MobileHostDestination } from "@ui/pages/chat/chat-mobile-host.ts";
import type { createChatPaneRails } from "@ui/pages/chat/chat-pane-rails.ts";
import type { ResolvedBoardView } from "@ui/pages/chat/chat-pane-shared.ts";
import type { SubagentRoster } from "@ui/pages/chat/chat-spawned-subagent.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { ChatProps } from "@ui/pages/chat/chat-view-frame.ts";
import type { ChatProcessShowRequest } from "@ui/pages/chat/components/chat-details-types.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type {
  RegionMethods,
  SidebarPanelDefinition,
  SidebarRegionCallbacks,
} from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { SidebarLayout, SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import type { PaneView } from "./chat-pane";
import type { PaneConversation, PaneCore, PaneFeature, PaneLiveHooks } from "./pane-core";

export type { ResolvedBoardView } from "@ui/pages/chat/chat-pane-shared.ts";

/** MobileHostDestination of ui/src, with views in place of its JSX members. */
export type PaneMobileDestination = Omit<MobileHostDestination, "page" | "backTo"> & {
  page?: Omit<
    NonNullable<MobileHostDestination["page"]>,
    "content" | "render" | "heading" | "headerActions"
  > & { view?: PaneView; headingView?: PaneView; actionsView?: PaneView };
  backTo?: PaneMobileDestination;
};

/** The sheet of the phone layout. Assignable to the ChatMobileHost that neutral modules take. */
export type PaneMobileHost = Omit<ChatMobileHost, "destination" | "navigate"> & {
  destination: PaneMobileDestination;
  navigate: (destination: PaneMobileDestination, source?: HTMLElement) => void;
};

/** One panel of the side region, whether or not it is in the layout. For tabs and header menus. */
export type PanePanelDefinition = Omit<
  SidebarPanelDefinition,
  "icon" | "content" | "view" | "loading" | "empty"
> & {
  icon: IconName;
  /** Undefined when the panel has nothing to show; then `empty` applies. */
  view?: PaneView;
  loading: { variant: string; label: string };
  empty: { description: string };
};

/** The mounted side region. Source: `sidebarRegionView` and, as `element`, `sidebarRegionElement`. */
export type PaneRegionView = RegionMethods & {
  readonly element: HTMLElement;
  readonly updateComplete: Promise<unknown>;
};

/** Panel toggle events that wait until their panel is mounted. Source: `pendingPanelToggles`. */
export type PanePanelToggles = {
  /** The panel of such a slot must not refresh by itself when it is shown. */
  readonly pending: Signal<ReadonlySet<SessionPanelToggleSlot>>;
  /** U09 calls it when a panel is ready. Source: flushPendingPanelToggles. */
  flush(): void;
};

/** The mounted session details. Source: ChatDetails in components/chat-details.tsx. */
export type PaneDetailsView = {
  open(source: HTMLElement): void;
  close(): void;
  focusTrigger(): void;
  focusReturnedProcess(instanceId: string, source: HTMLButtonElement): void;
};

/** The subagents of the session. */
export type PaneChildRoster = Readonly<Required<Omit<SubagentRoster, "subagentParentKey">>> & {
  readonly subagentParentKey: string | undefined;
};

export type PaneDashboardDefaultAction =
  | { readonly kind: "status"; readonly label: string; readonly description: string }
  | {
      readonly kind?: undefined;
      readonly label: string;
      readonly description: string;
      readonly disabled: boolean;
      readonly onActivate: () => void;
    };

/**
 * Side region, board, phone sheet, details handle and child sessions of one pane. U09 implements it
 * and gets everything from PaneCore. U07 and U08 use it.
 *
 * Covers "U07 uses from U09" and "U08 uses from U09" in section 6 of chat-core.md. Names are those
 * of the source unless a note says otherwise.
 *
 * U09 also builds `layout`, `definitions` and `callbacks`, which chat-pane-layout-render.ts:296-590
 * built in U07 out of the members below. So these are not in the port. U09 keeps them private:
 * - boardPanelSource, sessionDiscussionSource, companionIntents: read by the definitions only
 * - commitSidebarPanelResize, takeReviewReturn, restoreReviewReturn: used by the callbacks only
 * - presentSidebarLayout: `layout`
 *
 * U07 called the following at fixed moments. U09 now does it in the hook that is named:
 * - forgetMobilePresentation, matchesSessionPresentation, sessionDiscussion.forgetState:
 *   `beforeSessionChange`, and `presentedChanged(false)`
 * - syncRetainedBoardSession: `inputsChanged`
 * - resolveBoardProvider, releaseBoardProviderLease, handleBoardCommand, refreshBoardSubscriptions:
 *   none; U09 follows inputs.boardProvider and the host's session, agent, client and hello itself
 * - initializeBrowserSidebarLayout: none; after each render, as chat-pane-lifecycle.ts:709 does
 * - probeSessionDiscussion: `hydrate`
 *
 * Also in U09: the MCP app launch (inputs.mcpAppLaunch, chat-pane-mcp-app.ts), which
 * mountPanelActions in U07 set up.
 *
 * From header-layout.ts (U08) to U09, since they only call panels: processesOpener as
 * `openProcesses`, returnToProcessDetails (private, for the processes panel), and headerDetailsRef
 * as `registerDetails` and `detailsView`.
 */
export interface PanePanels extends PaneFeature {
  /** onEvent: sessions.processes.changed, session.tool and sessions.changed. */
  readonly hooks: PaneLiveHooks<
    "onConnectionChanged" | "onConnected" | "onDisconnected" | "onAgentsLoaded" | "onEvent"
  >;
  /** Call before `host.sessionKey` gets this value, also when it may be the same conversation. */
  beforeSessionChange(nextSessionKey: string): void;

  /** `host.sidebarLayout`, without a dashboard that is not available and fitted to the pane. */
  readonly savedLayout: Signal<SidebarLayout>;
  /** What is on screen: `savedLayout` as a narrow pane or the phone sheet shows it. */
  readonly layout: Signal<SidebarLayout>;
  readonly definitions: Signal<readonly PanePanelDefinition[]>;
  readonly callbacks: Signal<SidebarRegionCallbacks>;
  /** Source: layoutRails. Opening and closing a slot, and the state of the files panel. */
  readonly rails: Signal<ReturnType<typeof createChatPaneRails>>;
  readonly region: Signal<PaneRegionView | null>;
  /** For the view of the region. Returns the function that takes it back. */
  registerRegion(view: PaneRegionView): () => void;

  /** Whether the slot is on screen in this layout; without one, in `host.sidebarLayout`. */
  isSlotShown(slot: SidebarSlotId, layout?: SidebarLayout): boolean;
  /** Fits, stores and shows the layout. */
  commitSidebarLayout(
    layout: SidebarLayout,
    options?: Parameters<ChatPageHost["updateSidebarLayout"]>[1],
  ): void;
  /** A stored layout as this pane may open it: a compact or phone pane starts with the chat. */
  restorePaneSidebarLayout(layout: SidebarLayout): SidebarLayout;
  setChatSidePanelOpen(open: boolean, layout?: SidebarLayout): void;
  toggleConversationPanel(): void;
  requestBackgroundPanel(
    slot: "subagents" | "processes" | "context",
    intent: "open" | "close" | "toggle",
    processTarget?: ChatProcessShowRequest,
  ): void;
  /** Shows the panel in the phone sheet after something else opened it. */
  onSidebarPanelOpened(slot: SidebarSlotId): void;
  /**
   * Panel shortcuts (chat-pane-lifecycle.ts:290-318). True when the key was used. The core first
   * offers it to PaneSessionFeatures.handleArchiveSessionShortcut.
   */
  handlePanelShortcut(event: KeyboardEvent): boolean;
  /** U08 calls it once, with the port of chat-pane-session-panel-toggle.ts. */
  registerPanelToggles(toggles: PanePanelToggles): () => void;

  /** Undefined for catalog sessions. */
  readonly sessionPresentation: Signal<"desktop" | "mobile" | undefined>;
  readonly usesMobileHost: Signal<boolean>;
  /** Undefined unless `usesMobileHost`. */
  readonly mobileHost: Signal<PaneMobileHost | undefined>;
  /** Does nothing unless `usesMobileHost`. */
  navigateMobileHost(destination: PaneMobileDestination, source?: HTMLElement): void;

  readonly detailsView: Signal<PaneDetailsView | null>;
  registerDetails(view: PaneDetailsView): () => void;
  /**
   * Shows a diff that was opened from the details. Closing it returns the focus to `source`.
   * Source: the writes of `reviewReturn` in header-layout.ts:269.
   */
  openReview(content: SidebarContent, source: HTMLButtonElement): void;

  /** Source: projectChildRoster(resolveChatReadTarget()). */
  readonly childRoster: Signal<PaneChildRoster>;
  /**
   * The core calls it after it applied a new session list. On a changed connection, agent or
   * configuration and on `presentedChanged` U09 does it by itself.
   */
  refreshSwarmRoster(): void;
  /** Null shows the list. */
  showSubagents(subagentKey: string | null, focus?: boolean): void;
  /** Undefined while there is no session that could have processes. */
  readonly openProcesses: Signal<((instanceId?: string) => void) | undefined>;
  openContextPanel(): void;
  /** Opens a side chat. Resolves to whether it was opened. */
  openSessionCompanion(question: string, draft?: string): Promise<boolean>;

  readonly resolveBoardView: Signal<ResolvedBoardView>;
  readonly resolveBoardConversation: Signal<PaneConversation>;
  readonly isBoardPanelAvailable: Signal<boolean>;
  /** The provider of the view is the real one, not the placeholder. See PaneCore.detailsOutputs. */
  readonly boardReady: Signal<boolean>;
  /** Shows a cached board until the gateway answers. Source: boardProviderLease.restoreSnapshot. */
  restoreBoardSnapshot(snapshot: BoardSnapshot, receivedAtMs: number): void;
  showDashboard(expanded: boolean): void;
  /** For ChatPaneHandle. Undefined when neither the user nor the route chose a face. */
  captureNavigationFace(): BoardFace | undefined;
  /** The menu entry that makes the present view the default of the session. */
  readonly dashboardDefaultMenuAction: Signal<PaneDashboardDefaultAction | undefined>;
  /** Set while one widget fills the visible dashboard. */
  readonly pageBoardWidgetMenu: Signal<BoardWidgetPageMenu | undefined>;

  /** Null when the session has no discussion. */
  readonly resolveSessionDiscussionAction: Signal<{
    readonly active: boolean;
    readonly label: string;
    readonly onToggle: () => void;
  } | null>;
  openSessionDiscussionSlot(): void;

  /** `close` closes the menu when it no longer belongs to the conversation. */
  onHeaderVersionsOpenChange(open: boolean, close?: () => void): void;
  /** Loads the branches again if a list of versions is open. */
  renewPresentedChatBranches(): void;

  registerBrowserAnnotationFocus(attachmentId: string, button: HTMLButtonElement): () => void;
  /** Also accepts other attachments and then does nothing. */
  removeBrowserAnnotation(attachment: ChatAttachment): void;
}

/**
 * PaneCore, and what only the contents of the panels need. It is not in PaneCore, so that U08 does
 * not depend on it.
 */
export interface PanePanelsCore extends PaneCore {
  /**
   * What the pane passes to the conversation view. Source: `paneChatProps` in
   * chat-pane-layout-render.ts:217. U09 reads it on demand: for the detail panel, the attachments
   * in the files panel, the tabs of the browser panel and the name and picture of the assistant.
   * It may use members of PanePanels, since nothing reads it while the panels are created.
   *
   * The type is `any` here, since parts of it live in .tsx files: annotate what you read. Keep the
   * functions in it the same from one value to the next, or the attachments are listed again.
   */
  readonly chatProps: Signal<ChatProps>;
}

/** U09 exports such a function. U07 calls it first, in the injection context of the pane. */
export type CreatePanePanels = (core: PanePanelsCore) => PanePanels;

export const PANE_PANELS = new InjectionToken<PanePanels>("PanePanels");
