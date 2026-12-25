import type { TemplateRef } from "@angular/core";
import type { GatewaySessionRow, SessionBranch } from "@ui/api/types.ts";
import type { BoardWidgetPageMenu } from "@ui/components/board/board-widget-cell-options.ts";
import type { GatewayStatusProps } from "@ui/components/gateway-status.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import type { WorkspaceIconSource } from "@ui/components/workspace-icon-source.ts";
import type { AgentIdentity } from "@ui/lib/identity-avatar-view.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import type { ChatHeaderSharingSnapshot } from "@ui/pages/chat/chat-header-viewers-snapshot.ts";
import type { ChatMobilePeopleMentions } from "@ui/pages/chat/chat-mobile-people-mentions.ts";
import type { ChatMobilePeople } from "@ui/pages/chat/chat-mobile-people.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { SidebarLayout, SidebarSlotId } from "@ui/pages/chat/sidebar-layout.ts";
import type {
  ChatSessionSharingProps,
  PreparedChatSessionSharing,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import type { SessionMenu } from "../../../pages/chat/session-features/session-menu";
import type { SessionPlacementPresentation } from "../../../pages/sessions/state/operations/placement-picker";
import type { KeyboardShortcutCombo } from "../../../shared/ui/kbd";
import type { PaneRunStop } from "../../contracts/pane-core";
import type { PaneMobileHost, PanePanelDefinition } from "../../contracts/pane-panels";
import type { HeaderMenuQuickAction } from "../../tools/rich-cards/quick-action";
import type { ChatSessionVersionsMobileProps } from "./chat-session-versions-mobile";
import type { ChatPanePlacementProps } from "./machine-presentation";

export type ChatPaneHeaderAction = "reveal" | "copy-path" | "copy-branch";

export type HeaderPanelAction = HeaderMenuQuickAction & { shortcut?: KeyboardShortcutCombo };

/** What the menus for the panels and the split view offer. */
export type ChatPaneLayoutMenuProps = {
  readonly paneId: string;
  readonly narrow: boolean;
  /** The phone layout: the panels come first, and the button has no text. */
  readonly mobile?: boolean;
  readonly actionsDisabled?: boolean;
  readonly panelMenuActions?: readonly HeaderPanelAction[];
  readonly layoutMenuActions?: readonly HeaderMenuQuickAction[];
  readonly sidebarLayout?: SidebarLayout;
  readonly panelDefinitions?: readonly Pick<
    PanePanelDefinition,
    "slot" | "label" | "headerLink"
  >[];
  readonly onLayoutChange?: ChatPageHost["updateSidebarLayout"];
  readonly onToggleSidePanel?: () => void;
  readonly onCloseSidePanel?: (slot: SidebarSlotId) => void;
  readonly onOpenSplitView?: () => void;
  readonly onSplitDown?: (paneId: string) => void;
  readonly onSplitRight?: (paneId: string) => void;
  readonly onClosePane?: (paneId: string) => void;
};

/** The details of the session, as far as the header has to know them. */
export type ChatPaneDetailsControl = {
  /** "desktop": the details show the computer of the session, so the header does not. */
  readonly nativePresentation?: "desktop" | "mobile";
  /** The conversation is not in the main area, so the details have no place of their own. */
  readonly externalTrigger?: boolean;
  readonly mobileHost?: PaneMobileHost;
};

export type ChatPaneHeaderProps = ChatPaneLayoutMenuProps & {
  readonly presented: boolean;
  readonly mergedChrome: boolean;
  readonly navDrawerOpen?: boolean;
  readonly gatewayStatus?: GatewayStatusProps | null;
  readonly title: string;
  readonly agent?: AgentIdentity & { name: string };
  readonly titlePending?: boolean;
  readonly session: GatewaySessionRow | undefined;
  readonly incognito?: boolean;
  readonly showOwnerChip?: boolean;
  readonly ownerViewing?: boolean;
  readonly personActivity?: PersonActivityRouting;
  readonly catalog: boolean;
  readonly catalogColor?: string;
  readonly sessionColor?: string;
  /** False hides the list of versions; undefined is not known yet. */
  readonly hasVersions?: boolean;
  readonly editing: boolean;
  readonly renameValue: string;
  readonly workspaceRoot: string | null;
  readonly workspaceLabel: string | null;
  readonly workspaceIcon: WorkspaceIconSource | null;
  readonly parentSession: { readonly key: string; readonly title: string } | null;
  readonly branch: string | null;
  readonly branches: readonly SessionBranch[];
  readonly branchSwitchDisabledReason: string | null;
  readonly platform: string | null;
  readonly canReveal: boolean;
  readonly copiedAction: ChatPaneHeaderAction | null;
  readonly renameDisabledReason?: string;
  readonly runningSubagentCount?: number;
  readonly dashboardWidgetMenu?: BoardWidgetPageMenu;
  /** The same, when the session menu has to offer it because the dashboard shows no menu. */
  readonly sessionMenuWidgetMenu?: BoardWidgetPageMenu;
  readonly panelActionDestinations?: { readonly main: boolean; readonly side: boolean };
  /** The side region draws the button for the panels. */
  readonly externalPanelsToggle?: boolean;
  readonly detailsControl?: ChatPaneDetailsControl;
  readonly onOpenDetails?: (source: HTMLElement) => void;
  readonly conversationVisible?: boolean;
  readonly onToggleConversation?: () => void;
  readonly runAction?: PaneRunStop;
  readonly presence?: {
    readonly staticUsers: readonly PresenceViewer[];
    readonly totalCount?: number;
    readonly personActivity?: PersonActivityRouting;
  };
  readonly sharingControl?: ChatSessionSharingProps;
  readonly sharingPlaceholder?: ChatHeaderSharingSnapshot;
  readonly mobileSharing?: PreparedChatSessionSharing;
  readonly mobileVersions?: ChatSessionVersionsMobileProps;
  readonly mobilePeople?: ChatMobilePeople;
  readonly mobilePeopleMentions?: ChatMobilePeopleMentions;
  readonly onOpenDashboard?: (source: HTMLElement) => void;
  readonly publicAccessIndicator?: ChatSessionSharingProps;
  readonly readMachineName?: () => Promise<string | undefined>;
  readonly onMobilePlacementStop?: (machineName?: string) => Promise<void>;
  readonly onMobilePlacementMove?: (presentation: SessionPlacementPresentation) => Promise<void>;
  readonly placementControl?: ChatPanePlacementProps;
  /** Undefined for a session of an agent's catalog. */
  readonly sessionMenu?: SessionMenu;
  readonly onOpenCommandPalette?: (source: HTMLElement) => void;
  readonly onBeginRename: () => void;
  readonly onRenameInput: (value: string) => void;
  readonly onCommitRename: () => void;
  readonly onCancelRename: () => void;
  readonly onMenuOpenChange: (open: boolean) => void;
  readonly onMenuAction: (action: ChatPaneHeaderAction) => void;
  readonly onOpenParentSession: (sessionKey: string) => void;
  readonly onOpenAgentSettings?: (agentId: string) => void;
  readonly onBranchSelect: (leafEntryId: string) => void;
  readonly onVersionsOpenChange?: (open: boolean, close?: () => void) => void;
};

/** For the details, which the header places among its actions. */
export type ChatHeaderDetailsContext = {
  /** Set for a session that has a computer to show. */
  readonly placement: ChatPanePlacementProps | undefined;
  /** Opens the page of that computer in the sheet of the phone layout. */
  readonly onOpenMachine: (() => void) | undefined;
  readonly versions: ChatSessionVersionsMobileProps | undefined;
};

/** For the pictures of the people in the phone header. Source: props of ChatMobilePeopleGrid. */
export type ChatHeaderPeopleGridContext = {
  readonly people: ChatMobilePeople;
  readonly label: string;
  readonly morePeople: (count: number) => string;
  /** Id for the page of people, which the button controls. */
  readonly controls: string;
  readonly expanded: boolean;
  readonly onOpen: (source: HTMLElement) => void;
};

/** For the page of people. Source: props of ChatPaneMobilePeople. */
export type ChatHeaderPeoplePageContext = {
  readonly header: ChatPaneHeaderProps;
  readonly controls: string;
  readonly onClose: () => void;
  readonly onOpenSharing: () => void;
};

type Slot<Context> = TemplateRef<{ $implicit: Context }>;

/**
 * Parts of the details that the header shows. The pane passes a template for each, so that the
 * header does not depend on them:
 *
 *     <ng-template #details let-context><openclaw-chat-details [placement]="context.placement" … />
 */
export type ChatPaneHeaderSlots = {
  readonly details?: Slot<ChatHeaderDetailsContext>;
  readonly peopleGrid?: Slot<ChatHeaderPeopleGridContext>;
  readonly peoplePage?: Slot<ChatHeaderPeoplePageContext>;
  /** The page about the computer of the session. */
  readonly machinePage?: Slot<ChatPanePlacementProps>;
};
