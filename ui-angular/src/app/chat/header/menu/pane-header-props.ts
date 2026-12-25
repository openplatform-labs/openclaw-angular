import { computed, type Signal, untracked } from "@angular/core";
import { COMMAND_PALETTE_OPEN_EVENT } from "@ui/components/command-palette-contract.ts";
import { isSidebarSlotVisible, sidebarMainPanel } from "@ui/pages/chat/sidebar-layout.ts";
import type { ChatSessionFeatures } from "../../../pages/chat/session-features";
import type { PaneCore } from "../../contracts/pane-core";
import type { PanePanels } from "../../contracts/pane-panels";
import type { ChatPaneHeaderProps } from "./pane-header.types";

type Panels = Pick<
  PanePanels,
  | "commitSidebarLayout"
  | "definitions"
  | "layout"
  | "mobileHost"
  | "onHeaderVersionsOpenChange"
  | "rails"
  | "savedLayout"
  | "sessionPresentation"
  | "setChatSidePanelOpen"
  | "toggleConversationPanel"
  | "usesMobileHost"
>;
type Core = Pick<
  PaneCore,
  "connectedClient" | "connectionGeneration" | "inputs" | "placement" | "presented"
>;
type Features = Pick<ChatSessionFeatures, "actions" | "header" | "headerActions" | "menu">;

/**
 * Joins what the pane, its panels and its session features know into the props of the header. Null
 * for a pane without one. Port of renderPaneHeader in ui/src/pages/chat/chat-pane-header.ts.
 */
export function createChatPaneHeaderProps(
  core: Core,
  panels: Panels,
  features: Features,
): Signal<ChatPaneHeaderProps | null> {
  const { actions, header, headerActions, menu } = features;
  const { inputs, placement } = core;
  const row = () => untracked(header)?.session;
  const layout = computed(() =>
    panels.usesMobileHost() ? panels.layout() : panels.savedLayout(),
  );
  const sideOpen = () => {
    const { expanded, open } = untracked(layout);
    return open === true && !expanded;
  };

  // Stable, so that a changed model does not renew every control of the header.
  const callbacks = {
    onLayoutChange: (next, options) => panels.commitSidebarLayout(next, options),
    onToggleSidePanel: () => panels.setChatSidePanelOpen(!sideOpen(), untracked(layout)),
    onCloseSidePanel: (slot) => untracked(panels.rails).closePanelSlot(slot),
    onOpenCommandPalette: () => window.dispatchEvent(new Event(COMMAND_PALETTE_OPEN_EVENT)),
    onBeginRename: () => {
      const current = row();
      if (current) {
        actions.beginRename(current);
      }
    },
    onRenameInput: (value) => actions.setRenameValue(value),
    onCommitRename: () => actions.commitRename(),
    onCancelRename: () => actions.cancelRename(),
    onMenuOpenChange: (open) => {
      const current = row();
      if (!open) {
        panels.onHeaderVersionsOpenChange(false);
      } else if (current) {
        headerActions.loadWorkspace(current);
      }
    },
    onMenuAction: (action) => {
      const model = untracked(header);
      if (model?.session) {
        actions.runWorkspaceAction(action, model.session, model.workspaceRoot, model.branch);
      }
    },
    onOpenParentSession: (sessionKey) => headerActions.openParentSession(sessionKey),
    onOpenAgentSettings: (agentId) => headerActions.openAgentSettings(agentId),
    onBranchSelect: (leafEntryId) => headerActions.selectVersion(leafEntryId),
    onVersionsOpenChange: (open, close) => panels.onHeaderVersionsOpenChange(open, close),
  } satisfies Partial<ChatPaneHeaderProps>;
  const retryVersions = () => headerActions.retryVersions();
  const openDetails = (source: HTMLElement) => headerActions.openDetails(source);
  const openDashboard = () => headerActions.openDashboard();
  const toggleConversation = () => panels.toggleConversationPanel();
  const readMachineName = () => headerActions.readMachineName();
  const stopPlacement: ChatPaneHeaderProps["onMobilePlacementStop"] = async (machineName) => {
    const current = row();
    if (current) {
      await placement.change(current, "reclaim", undefined, machineName);
    }
  };
  const movePlacement: ChatPaneHeaderProps["onMobilePlacementMove"] = async (presentation) => {
    const current = row();
    if (current) {
      await placement.change(current, "move", presentation);
    }
  };

  /** Another computer, session or connection makes a new reader, which is then asked again. */
  const machine = computed(
    () => {
      const session = header()?.session;
      const runner = session?.placement?.state === "active" ? session.placement.runner : undefined;
      return [
        runner?.deviceId,
        session?.key,
        session?.agentRuntime?.id,
        core.connectedClient(),
        core.connectionGeneration(),
      ] as const;
    },
    { equal: (a, b) => a.every((value, index) => value === b[index]) },
  );
  const machineReader = computed(() => {
    const [deviceId, , , client] = machine();
    return deviceId && client ? () => readMachineName() : undefined;
  });

  return computed((): ChatPaneHeaderProps | null => {
    const model = header();
    if (!model) {
      return null;
    }
    const { boardWidgetMenu, dashboardDefault, narrow, versions, viewers } = model;
    const presentation = panels.sessionPresentation();
    const currentLayout = layout();
    const mainSlot = sidebarMainPanel(currentLayout)?.slot ?? "conversation";
    const conversationMain = mainSlot === "conversation";
    const compact = inputs.compact();
    const withDetails = !model.catalog && !compact;
    const conversationVisible = isSidebarSlotVisible(panels.layout(), "conversation");
    return {
      ...callbacks,
      paneId: inputs.paneId(),
      presented: core.presented(),
      narrow,
      mergedChrome: model.mergedChrome,
      navDrawerOpen: model.navDrawerOpen,
      gatewayStatus: model.gatewayStatus,
      title: model.title,
      titlePending: model.titlePending,
      agent: model.agent,
      session: model.session,
      incognito: model.incognito,
      sessionColor: model.catalog ? undefined : model.sessionColor,
      catalogColor: model.catalog ? model.sessionColor : undefined,
      hasVersions: model.hasVersions,
      showOwnerChip: model.showOwnerChip,
      ownerViewing: model.ownerViewing,
      personActivity: model.personActivity,
      catalog: model.catalog,
      editing: model.editing,
      renameValue: model.renameValue,
      renameDisabledReason: model.renameDisabledReason,
      workspaceRoot: model.workspaceRoot,
      workspaceLabel: model.workspaceLabel,
      workspaceIcon: model.workspaceIcon,
      parentSession: model.parentSession,
      branch: model.branch,
      branches: versions.branches,
      branchSwitchDisabledReason: model.branchSwitchDisabledReason,
      mobileVersions: {
        scopeKey: versions.scopeKey,
        branches: versions.branches,
        query: versions.query.status === "idle" ? { status: "loading" } : versions.query,
        branchSwitchDisabledReason: versions.disabledReason,
        onBranchSelect: callbacks.onBranchSelect,
        onRetry: versions.canRetry ? retryVersions : undefined,
      },
      platform: model.platform,
      canReveal: model.canReveal,
      copiedAction: model.copiedAction,
      actionsDisabled: model.actionsDisabled,
      panelMenuActions: model.panelActions.map(({ run, ...action }) => ({
        ...action,
        onActivate: run,
      })),
      layoutMenuActions: dashboardDefault
        ? [{ id: "dashboard-default", icon: "check", ...dashboardDefault }]
        : [],
      dashboardWidgetMenu: boardWidgetMenu,
      sessionMenuWidgetMenu:
        presentation === "desktop" && !compact && !inputs.subagentReader()
          ? undefined
          : boardWidgetMenu,
      runningSubagentCount: model.runningSubagentCount,
      sidebarLayout: currentLayout,
      panelDefinitions: panels.definitions(),
      panelActionDestinations: model.panelDestinations,
      externalPanelsToggle: presentation === "desktop",
      detailsControl: withDetails
        ? {
            nativePresentation: presentation,
            externalTrigger: presentation !== "desktop" && !conversationMain,
            mobileHost: panels.mobileHost(),
          }
        : undefined,
      onOpenDetails: withDetails ? openDetails : undefined,
      conversationVisible: withDetails ? conversationVisible : undefined,
      onToggleConversation:
        withDetails &&
        presentation !== "desktop" &&
        !conversationMain &&
        mainSlot !== "dashboard"
          ? toggleConversation
          : undefined,
      runAction: model.runStop,
      presence: viewers
        ? {
            staticUsers: viewers.users,
            totalCount: viewers.totalCount,
            personActivity: model.personActivity,
          }
        : undefined,
      sharingControl: model.sharingControl,
      sharingPlaceholder: model.sharingPlaceholder,
      publicAccessIndicator: narrow ? model.sharing : undefined,
      mobileSharing: model.sharing,
      mobilePeople: model.people,
      mobilePeopleMentions: model.peopleMentions,
      onOpenDashboard: model.canOpenDashboard ? openDashboard : undefined,
      readMachineName: machineReader(),
      onMobilePlacementStop: model.session ? stopPlacement : undefined,
      onMobilePlacementMove: model.session ? movePlacement : undefined,
      placementControl: model.placement,
      sessionMenu: model.catalog ? undefined : menu,
      onOpenSplitView: inputs.viewport()?.onOpenSplitView,
      onSplitDown: inputs.onSplitDown(),
      onSplitRight: inputs.onSplitRight(),
      onClosePane: inputs.onClosePane(),
    };
  });
}
