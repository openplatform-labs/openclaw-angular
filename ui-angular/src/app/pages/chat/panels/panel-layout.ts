import { computed, untracked } from "@angular/core";
import { isNativeMobileHost } from "@ui/app/native-web-chrome.ts";
import {
  presentMobileSidebarLayout,
  resolveSidebarLayoutForBoard,
} from "@ui/pages/chat/chat-pane-sidebar-layout.ts";
import type { ResolvedBoardView } from "@ui/pages/chat/chat-pane-shared.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { SidebarLayout, SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  closeSlot,
  fitSidebarLayout,
  initializeBrowserSidebarWidth,
  isSidebarSlotVisible,
  openSlot,
  presentNarrowSidebarLayout,
  promoteSidebarPanel,
  resizeSidebarPanel,
  setSidebarOpen,
  SIDEBAR_NARROW_BREAKPOINT_PX,
  sidebarDock,
  sidebarMainPanel,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { MobileHostState } from "./mobile-host";
import type { PanelScope } from "./panel-scope";

export type SidebarLayoutOptions = Parameters<ChatPageHost["updateSidebarLayout"]>[1];

/**
 * The layout of the side region: what is stored, what fits the pane and what is on screen.
 * The arithmetic and the storage are those of ui/src (sidebar-layout*.ts).
 */
export function createPanelLayout(
  scope: PanelScope,
  mobile: MobileHostState,
  boardView: () => ResolvedBoardView,
) {
  const { core, host, inputs, region } = scope;

  const present = (layout: SidebarLayout): SidebarLayout => {
    // Side chats of earlier versions were panels; now they are panes of their own.
    const panels = layout.columns[0]?.panels.some((panel) => panel.slot === "companion")
      ? closeSlot(layout, "companion")
      : layout;
    const sheet = mobile.present(panels);
    if (sheet) {
      return presentMobileSidebarLayout(panels, sheet);
    }
    return core.mergedChrome() ? presentNarrowSidebarLayout(panels, { allPanels: true }) : panels;
  };

  const saved = computed(() =>
    resolveSidebarLayoutForBoard({
      board: boardView(),
      layout: host.sidebarLayout,
      paneWidth: core.paneWidth,
    }),
  );
  const shown = computed(() => present(saved()));
  const isShown = (slot: SidebarSlotId, layout = host.sidebarLayout) =>
    isSidebarSlotVisible(present(layout), slot);

  const fit = (layout: SidebarLayout) => {
    const width = untracked(core.paneWidth);
    return width >= SIDEBAR_NARROW_BREAKPOINT_PX
      ? (fitSidebarLayout(layout, width) ?? layout)
      : layout;
  };

  /** Gives a browser that opens for the first time the space beside the composer. */
  const sizeBrowser = (layout: SidebarLayout): SidebarLayout => {
    const composer = untracked(core.composerShell);
    if (
      !layout.columns[0]?.browserWidthPending ||
      !isSidebarSlotVisible(layout, "browser") ||
      !composer?.isConnected
    ) {
      return layout;
    }
    const inset = Number.parseFloat(
      getComputedStyle(composer).getPropertyValue("--chat-composer-side-inset"),
    );
    return initializeBrowserSidebarWidth(
      layout,
      untracked(region)?.element.getBoundingClientRect().width ?? untracked(core.paneWidth),
      composer.getBoundingClientRect().width + (Number.isFinite(inset) ? inset : 0),
    );
  };

  const commit = (layout: SidebarLayout, options?: SidebarLayoutOptions): void =>
    untracked(() => {
      host.updateSidebarLayout(fit(sizeBrowser(layout)), options);
      if (!options?.automaticResource && !options?.retireAutomaticResource) {
        return;
      }
      const sheet = mobile.present(host.sidebarLayout);
      if (options.automaticResource && sheet && !sheet.open) {
        sheet.navigate({ area: "panels", slot: options.automaticResource });
      } else if (
        options.retireAutomaticResource &&
        sheet?.destination.area === "panels" &&
        !host.sidebarLayout.open
      ) {
        sheet.close();
      }
    });

  return {
    saved,
    shown,
    present,
    isShown,
    commit,
    /** Call after a render, when the browser has a place to measure. */
    sizeBrowserAfterRender: () =>
      untracked(() => {
        const layout = sizeBrowser(host.sidebarLayout);
        if (layout !== host.sidebarLayout) {
          host.updateSidebarLayout(layout, { geometryOnly: true });
        }
      }),

    /** `rendered` is the layout whose divider moved. Only the size is stored. */
    resize(
      rendered: SidebarLayout,
      columnId: string,
      size: number,
      options?: { persist?: boolean },
    ): void {
      untracked(() => {
        const fitted = fit(resizeSidebarPanel(rendered, columnId, size));
        const column = fitted.columns.find((entry) => entry.id === columnId);
        const fittedSize = sidebarDock(fitted) === "bottom" ? column?.height : column?.width;
        const update = { geometryOnly: true, persist: options?.persist };
        if (
          fittedSize !== undefined &&
          host.sidebarLayout.columns.some((entry) => entry.id === columnId)
        ) {
          host.updateSidebarLayout(
            resizeSidebarPanel(host.sidebarLayout, columnId, fittedSize),
            update,
          );
        } else {
          commit(fitted, update);
        }
      });
    },

    /** A dock and a phone start with the conversation, unless the route asks for the dashboard. */
    restore(layout: SidebarLayout): SidebarLayout {
      return untracked(() => {
        if (
          !inputs.compact() &&
          (!isNativeMobileHost() ||
            inputs.routeFace() === "dashboard" ||
            inputs.dashboardExpanded())
        ) {
          return layout;
        }
        const conversation = layout.columns[0]?.panels.find(
          (panel) => panel.slot === "conversation",
        );
        const restored = conversation ? promoteSidebarPanel(layout, conversation.id) : layout;
        return { ...restored, open: false, expanded: false };
      });
    },

    setOpen(open: boolean, layout?: SidebarLayout): void {
      untracked(() => {
        const rendered = layout ?? host.sidebarLayout;
        const sheet = mobile.present(rendered);
        if (sheet) {
          if (open || sheet.suspended) {
            sheet.navigate(
              sheet.destination.area === "panels" ? sheet.destination : { area: "panels" },
            );
          } else {
            sheet.close();
          }
          return;
        }
        commit(
          setSidebarOpen(rendered, open),
          sidebarMainPanel(rendered)?.slot === "dashboard"
            ? { dashboardPresentation: "personal" }
            : undefined,
        );
      });
    },

    toggleConversation(): void {
      untracked(() => {
        const layout = scope.usesMobileHost() ? shown() : saved();
        const change = isSidebarSlotVisible(layout, "conversation") ? closeSlot : openSlot;
        commit(change(layout, "conversation"), { dashboardPresentation: "personal" });
      });
    },
  };
}

export type PanelLayout = ReturnType<typeof createPanelLayout>;
