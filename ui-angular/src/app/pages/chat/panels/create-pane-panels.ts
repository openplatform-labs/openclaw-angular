import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import type { SessionPanelToggleSlot } from "@ui/components/session-panel-toggle-buffer.ts";
import { resolveUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import { createMobileSheetScrollFades } from "@ui/pages/chat/chat-mobile-scroll-fades.ts";
import { resolveSidebarPanelShortcut } from "@ui/pages/chat/chat-pane-panel-shortcuts.ts";
import {
  openPreferredSidebarPanel,
  releaseAttachmentWorkspaceOwner,
} from "@ui/pages/chat/chat-pane-rails.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { closeSlot } from "@ui/pages/chat/sidebar-layout.ts";
import type {
  PaneDetailsView,
  PanePanels,
  PanePanelsCore,
  PanePanelToggles,
  PaneRegionView,
} from "../../../chat/contracts";
import { storeSignal } from "../../../core/state/store-signal";
import { createBackgroundPanels } from "./background-panels";
import { createBoardPanel, createBoardView } from "./board-panel";
import { createBrowserAnnotations } from "./browser-annotations";
import { createChildRoster } from "./child-roster";
import { createConversationVersions } from "./conversation-versions";
import { createDashboardDefault } from "./dashboard-default";
import { followLayoutSource } from "./layout-source";
import { createMcpApps } from "./mcp-apps";
import { createMobileHost } from "./mobile-host";
import { createPanelData } from "./panel-data";
import { createPanelDefinitions } from "./panel-definitions";
import { createPanelLayout } from "./panel-layout";
import { createPanelRails } from "./panel-rails";
import { createPanelScope } from "./panel-scope";
import { createPanelViews, PANE_PANEL_VIEWS } from "./panel-views";
import { createRegionCallbacks } from "./region-callbacks";
import { createReviewReturn } from "./review-return";
import { createSessionDiscussion } from "./session-discussion";
import { createSideRegion, type PaneSideRegion } from "./side-region";

const NO_TOGGLES: ReadonlySet<SessionPanelToggleSlot> = new Set();

/** PanePanels, and what the view of the side region needs besides. */
export type PanePanelsWithRegion = PanePanels & { readonly sideRegion: PaneSideRegion };

/**
 * Side region, board, phone sheet and child sessions of one pane. Needs the injection context of
 * the pane, which also provides PANE_PANEL_VIEWS. Everything ends with it.
 */
export function createPanePanels(core: PanePanelsCore): PanePanelsWithRegion {
  const { context, host, inputs } = core;
  const scope = createPanelScope(core);
  const details = signal<PaneDetailsView | null>(null);
  const toggles = signal<PanePanelToggles | null>(null);

  const conversation = computed(
    () =>
      resolveUiConversationIdentity(
        {
          assistantAgentId: host.assistantAgentId,
          agentsList: host.agentsList,
          hello: scope.gateway().hello,
        },
        host.sessionKey || inputs.sessionKey(),
      ),
    {
      equal: (left, right) =>
        left.sessionKey === right.sessionKey && left.agentId === right.agentId,
    },
  );

  const review = createReviewReturn(scope);
  // The sheet can show the list of versions, and reports when it opens or closes.
  const mobile = createMobileHost(scope, { review, renewVersions: () => versions.renew() });
  const versions = createConversationVersions(scope, () => untracked(mobile.versionsShown));

  const board = createBoardView(scope, conversation);
  const layout = createPanelLayout(scope, mobile, board.view);
  // Before the effects of the board, which then opens a requested dashboard in the stored layout.
  followLayoutSource(scope, layout, {
    beforeRestore: () => boardPanel.resetActivation(),
    restored: () => boardPanel.synchronize(),
  });
  const boardPanel = createBoardPanel(scope, board, conversation, layout);
  const discussion = createSessionDiscussion(scope, layout.commit);
  const roster = createChildRoster(scope);
  const background = createBackgroundPanels(scope, layout, mobile, () => untracked(details));
  const annotations = createBrowserAnnotations(scope);

  /** Back in the sheet leads to the details, if a control there opened the panel. */
  const onSidebarPanelOpened = (slot: SidebarSlotId) => {
    const { destination } = untracked(mobile.sheet);
    mobile.navigate({
      area: "panels",
      slot,
      backTo: destination.area === "details" ? destination : undefined,
    });
  };
  const views = createPanelViews(inject(PANE_PANEL_VIEWS, { optional: true }) ?? [], () => data);
  const rails = createPanelRails(scope, layout, {
    onPanelOpened: onSidebarPanelOpened,
    openSideChat: () => void background.openSideChat(""),
    supports: views.supports,
  });
  createMcpApps(scope, onSidebarPanelOpened);

  const pendingToggles = computed(() => toggles()?.pending() ?? NO_TOGGLES);
  const flushToggles = () => untracked(toggles)?.flush();
  const scrollFades = createMobileSheetScrollFades();
  const data = createPanelData({
    core,
    scope,
    layout,
    mobile,
    rails,
    background,
    discussion,
    board: boardPanel.source,
    pendingToggles,
    scrollFades,
  });
  const definitions = createPanelDefinitions(scope, data, views);
  const callbacks = createRegionCallbacks(scope, {
    layout,
    mobile,
    rails,
    review,
    forgetDiscussionUrl: discussion.forgetOpenUrl,
    focusDetailsTrigger: () => untracked(details)?.focusTrigger(),
  });

  const forgetPresentation = () => {
    versions.retire();
    mobile.forget();
  };

  // A layout that changed can give the browser its first place, or mount a panel that an event
  // waits for.
  effect(() => {
    layout.shown();
    scope.region();
    core.composerShell();
    pendingToggles();
    void core.awaitDomCommit().then((committed) => {
      if (committed) {
        flushToggles();
        layout.sizeBrowserAfterRender();
      }
    });
  });

  const selection = storeSignal(context.agentSelection, () => context.agentSelection.state);
  let agentId = untracked(() => host.assistantAgentId);
  effect(() => {
    selection();
    const next = host.assistantAgentId;
    untracked(() => {
      if (next !== agentId) {
        agentId = next;
        roster.dispose();
        roster.refresh();
      }
      versions.renew();
    });
  });

  inject(DestroyRef).onDestroy(() => {
    forgetPresentation();
    discussion.clear();
  });

  const handlePanelShortcut = (event: KeyboardEvent): boolean => {
    const slot = resolveSidebarPanelShortcut(event, () => ({
      state: host,
      desktopAvailable: isDesktopPanelAvailable(context.gateway.snapshot),
      discussion: host.connected && host.client ? true : null,
      discussionAvailable: discussion.available(),
      dashboardAvailable: () => !inputs.compact() && boardPanel.available(),
    }));
    if (!slot || !views.supports(slot)) {
      return false;
    }
    event.preventDefault();
    if (slot === "companion") {
      void background.openSideChat("");
      return true;
    }
    if (layout.isShown(slot)) {
      releaseAttachmentWorkspaceOwner(host, slot);
      layout.commit(closeSlot(host.sidebarLayout, slot));
    } else {
      layout.commit(openPreferredSidebarPanel(host, host.sidebarLayout, slot));
      mobile.navigate({ area: "panels", slot });
    }
    return true;
  };

  return {
    hooks: {
      onConnectionChanged() {
        scope.refreshGateway();
        discussion.clear();
        roster.dispose();
      },
      onConnected() {
        scope.refreshGateway();
        roster.refresh();
        versions.renew();
      },
      onDisconnected() {
        scope.refreshGateway();
        versions.renew();
      },
      onAgentsLoaded() {
        versions.renew();
      },
      // The processes and the subagents of ui/src follow the gateway events by themselves.
      onEvent() {},
    },
    inputsChanged: () => boardPanel.synchronize(),
    presentedChanged(presented) {
      if (presented) {
        roster.refresh();
        return;
      }
      boardPanel.resetActivation();
      forgetPresentation();
      roster.dispose();
    },
    hydrate: () => discussion.probe(host.sessionKey),
    beforeSessionChange(nextSessionKey) {
      untracked(() => {
        if (scope.conversationKey(nextSessionKey) !== scope.conversation()) {
          forgetPresentation();
        }
        discussion.forgetState(nextSessionKey);
      });
    },

    savedLayout: layout.saved,
    layout: layout.shown,
    definitions,
    callbacks,
    rails: rails.rails,
    region: scope.region.asReadonly(),
    registerRegion(view: PaneRegionView) {
      scope.region.set(view);
      return () => scope.region.update((current) => (current === view ? null : current));
    },
    isSlotShown: layout.isShown,
    commitSidebarLayout: layout.commit,
    restorePaneSidebarLayout(stored) {
      boardPanel.resetActivation();
      return layout.restore(stored);
    },
    setChatSidePanelOpen: layout.setOpen,
    toggleConversationPanel: layout.toggleConversation,
    requestBackgroundPanel: background.request,
    onSidebarPanelOpened,
    handlePanelShortcut: (event) => untracked(() => handlePanelShortcut(event)),
    registerPanelToggles(next) {
      toggles.set(next);
      return () => toggles.update((current) => (current === next ? null : current));
    },

    sessionPresentation: scope.sessionPresentation,
    usesMobileHost: scope.usesMobileHost,
    mobileHost: computed(() => mobile.present(layout.saved())),
    navigateMobileHost: mobile.navigate,

    detailsView: details.asReadonly(),
    registerDetails(view) {
      details.set(view);
      return () => details.update((current) => (current === view ? null : current));
    },
    openReview(content, source) {
      untracked(() => {
        const sheet = mobile.present(layout.saved());
        review.remember(content, source);
        host.handleOpenSidebar(content);
        mobile.navigate({ area: "panels", slot: "detail", backTo: sheet?.destination });
      });
    },

    childRoster: roster.roster,
    refreshSwarmRoster: roster.refresh,
    showSubagents: background.showSubagents,
    openProcesses: background.openProcesses,
    openContextPanel: background.openContext,
    openSessionCompanion: background.openSideChat,

    resolveBoardView: board.view,
    resolveBoardConversation: conversation,
    isBoardPanelAvailable: boardPanel.available,
    boardReady: computed(() => board.provider.current().ready),
    restoreBoardSnapshot: board.provider.restoreSnapshot,
    showDashboard: boardPanel.showDashboard,
    captureNavigationFace: boardPanel.captureNavigationFace,
    dashboardDefaultMenuAction: createDashboardDefault(scope, conversation),
    pageBoardWidgetMenu: boardPanel.pageWidgetMenu,

    resolveSessionDiscussionAction: discussion.action,
    openSessionDiscussionSlot: discussion.open,

    onHeaderVersionsOpenChange: versions.onMenuOpenChange,
    renewPresentedChatBranches: versions.renew,

    registerBrowserAnnotationFocus: annotations.registerButton,
    removeBrowserAnnotation: annotations.remove,

    sideRegion: createSideRegion(core, scope, {
      layout,
      background,
      scrollFades,
      panelReady: flushToggles,
    }),
  };
}
