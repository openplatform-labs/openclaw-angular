import { computed, untracked, type Signal } from "@angular/core";
import type { SidebarRegionCallbacks } from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { SidebarLayout } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  activatePanel,
  closeSidebarNewTab,
  finishSidebarCloseAll,
  isSidebarSlotVisible,
  openSidebarNewTab,
  promoteSidebarPanel,
  reorderPanel,
  replaceSidebarNewTab,
  setSidebarDock,
  sidebarActivePanel,
  sidebarSidePanels,
  toggleSidebarPanelExpanded,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { MobileHostState } from "./mobile-host";
import type { PanelLayout } from "./panel-layout";
import type { PanelRails } from "./panel-rails";
import type { PanelScope } from "./panel-scope";
import type { ReviewReturn } from "./review-return";

/**
 * What the tabs, dividers and menus of the side region do. Source: `nativeCallbacks` and
 * `callbacks` in chat-pane-layout-render.ts. Both sets act on the layout of the moment.
 */
export function createRegionCallbacks(
  scope: PanelScope,
  parts: {
    layout: PanelLayout;
    mobile: MobileHostState;
    rails: PanelRails;
    review: ReviewReturn;
    forgetDiscussionUrl: () => void;
    /** Where the focus goes when the control that opened a review is gone. */
    focusDetailsTrigger: () => void;
  },
): Signal<SidebarRegionCallbacks> {
  const { host, usesMobileHost } = scope;
  const { layout, mobile, rails, review } = parts;
  const saved = () => untracked(layout.saved);
  const panelById = (panelId: string) =>
    saved().columns[0]?.panels.find((panel) => panel.id === panelId);

  const desktop: SidebarRegionCallbacks & Required<Pick<SidebarRegionCallbacks, "newTab">> = {
    newTab: {
      open: (options) => host.updateSidebarLayout(openSidebarNewTab(saved(), options)),
      close: () => host.updateSidebarLayout(closeSidebarNewTab(host.sidebarLayout)),
      openPanel: (slot) => {
        const before = saved();
        rails.open(slot);
        host.updateSidebarLayout(
          slot === "companion"
            ? closeSidebarNewTab(host.sidebarLayout)
            : replaceSidebarNewTab(before, host.sidebarLayout, slot),
        );
      },
      finishCloseAll: () => {
        const next = finishSidebarCloseAll(host.sidebarLayout);
        if (next) {
          host.updateSidebarLayout(next);
        }
        return next !== null;
      },
    },
    activatePanel: (panelId) => {
      const slot = panelById(panelId)?.slot;
      if (slot === "dashboard" && !isSidebarSlotVisible(saved(), "dashboard")) {
        rails.open(slot);
      } else {
        host.updateSidebarLayout(activatePanel(saved(), panelId));
      }
      host.updateSidebarActivePanel(panelId);
    },
    promotePanel: (panelId) => host.updateSidebarLayout(promoteSidebarPanel(saved(), panelId)),
    togglePanelExpanded: (panelId) => {
      host.updateSidebarLayout(toggleSidebarPanelExpanded(saved(), panelId), {
        dashboardPresentation: "personal",
      });
      if (panelId !== undefined) {
        host.updateSidebarActivePanel(panelId);
      }
    },
    setDock: (dock) =>
      host.updateSidebarLayout(setSidebarDock(saved(), dock), { geometryOnly: true }),
    closeSlot: (slot) => {
      if (slot === "conversation") {
        layout.setOpen(false, saved());
        return;
      }
      if (slot === "discussion") {
        parts.forgetDiscussionUrl();
      }
      const reviewSource = slot === "detail" ? review.take() : undefined;
      rails.close(slot);
      if (!untracked(usesMobileHost) && sidebarSidePanels(host.sidebarLayout).length === 0) {
        review.restore(reviewSource, parts.focusDetailsTrigger);
      }
    },
    openSlot: rails.open,
    reorderPanel: (panelId, targetPanelId, placement) =>
      host.updateSidebarLayout(reorderPanel(saved(), panelId, targetPanelId, placement)),
    resizePanel: (columnId, size, options) => layout.resize(saved(), columnId, size, options),
    setOpen: (open) => layout.setOpen(open, saved()),
  };

  /** The sheet shows one panel at a time and must not change how a wide pane is expanded. */
  const updateCatalog = (next: SidebarLayout) => {
    const { expanded, expandedSide } = host.sidebarLayout;
    host.updateSidebarLayout({ ...next, expanded, expandedSide });
  };
  const phone: SidebarRegionCallbacks = {
    ...desktop,
    newTab: {
      ...desktop.newTab,
      open: (options) => {
        updateCatalog(openSidebarNewTab(host.sidebarLayout, options));
        mobile.navigate({ area: "panels" });
      },
      close: () => {
        updateCatalog(closeSidebarNewTab(host.sidebarLayout));
        mobile.navigate({ area: "panels" });
      },
    },
    activatePanel: (panelId) => {
      if (panelId === saved().newTab?.id) {
        updateCatalog(activatePanel(host.sidebarLayout, panelId));
        host.updateSidebarActivePanel(panelId);
        mobile.navigate({ area: "panels" });
        return;
      }
      const panel = panelById(panelId);
      if (panel) {
        mobile.navigate({ area: "panels", slot: panel.slot });
      }
    },
    togglePanelExpanded: (panelId) => {
      const panel = panelId ? panelById(panelId) : sidebarActivePanel(saved());
      if (panel) {
        mobile.navigate({ area: "panels", slot: panel.slot });
      }
    },
  };

  return computed(() => (usesMobileHost() ? phone : desktop));
}
