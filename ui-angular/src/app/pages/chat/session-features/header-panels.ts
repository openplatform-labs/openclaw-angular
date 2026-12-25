import type { IconName } from "@ui/components/icon-data.ts";
import { resolveChatPaneDesktopTarget } from "@ui/components/desktop/desktop-source.ts";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import type { KeyboardShortcutCombo } from "@ui/lib/keyboard-shortcut-contract.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { parseCatalogSessionKey } from "@ui/lib/sessions/catalog-key.ts";
import {
  isSidebarNewTabActive,
  isSidebarSlotVisible,
  sidebarActivePanel,
  sidebarMainPanel,
  type SidebarSlotId,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneCore } from "../../../chat/contracts/pane-core";
import type { PanePanels } from "../../../chat/contracts/pane-panels";
import type { PaneSources } from "./pane-parts";

export type HeaderPanelAction = {
  readonly id: string;
  readonly label: string;
  readonly icon: IconName;
  /** Undefined where the entry opens something that is not on or off. */
  readonly active?: boolean;
  readonly shortcut?: KeyboardShortcutCombo;
  readonly run: () => void;
};

/** The panels that the header menu offers for this session. Tracks what it reads. */
export function headerPanelActions(
  core: PaneCore,
  panels: PanePanels,
  sources: PaneSources,
): HeaderPanelAction[] {
  const { host } = core;
  const definitions = panels.definitions();
  const { closePanelSlot, openPanelSlot, sessionWorkspace } = panels.rails();
  const catalog = parseCatalogSessionKey(host.sessionKey) !== null;
  const mobile = panels.usesMobileHost();
  const isVisible = (slot: SidebarSlotId) =>
    mobile ? panels.isSlotShown(slot) : isSidebarSlotVisible(host.sidebarLayout, slot);
  const actions: HeaderPanelAction[] = [];
  const represented = new Set<SidebarSlotId>(["conversation"]);
  const add = (slot: SidebarSlotId | null, action: HeaderPanelAction) => {
    actions.push({
      ...action,
      shortcut: definitions.find((definition) => definition.slot === slot)?.shortcut,
    });
    if (slot) {
      represented.add(slot);
    }
  };

  const { onOpenDiff, onToggleBrowser, onToggleDesktop, onToggleTerminal } = sessionWorkspace;
  if (onToggleTerminal) {
    add("terminal", {
      id: "terminal",
      label: t("terminal.toggle"),
      icon: "terminal",
      run: () => onToggleTerminal(),
    });
  }
  if (onToggleBrowser) {
    add("browser", {
      id: "browser",
      label: t("browser.toggle"),
      icon: "globe",
      run: () => onToggleBrowser(),
    });
  }
  if (
    onToggleDesktop &&
    resolveChatPaneDesktopTarget(sources.row()) !== null &&
    isDesktopPanelAvailable(sources.gateway())
  ) {
    add("desktop", {
      id: "desktop",
      label: t("desktop.toggle"),
      icon: "monitor",
      run: () => onToggleDesktop(),
    });
  }
  const discussion = panels.resolveSessionDiscussionAction();
  if (discussion) {
    const active = mobile ? isVisible("discussion") : discussion.active;
    add("discussion", {
      id: "discussion",
      label: mobile
        ? t(active ? "chat.sessionDiscussion.hide" : "chat.sessionDiscussion.show")
        : discussion.label,
      icon: "messageSquare",
      active,
      run: () => {
        if (mobile && !panels.isSlotShown("discussion")) {
          panels.openSessionDiscussionSlot();
          panels.navigateMobileHost({ area: "panels", slot: "discussion" });
        } else {
          discussion.onToggle();
        }
      },
    });
  }
  if (onOpenDiff) {
    add(null, {
      id: "changes",
      label: t("chat.sessionDiff.show"),
      icon: "diff",
      run: () => onOpenDiff(),
    });
  }
  add("workspace", {
    id: "session-files",
    label: t(
      sessionWorkspace.collapsed ? "chat.workspaceFiles.showFiles" : "chat.workspaceFiles.collapse",
    ),
    icon: "fileText",
    active: !sessionWorkspace.collapsed,
    run: () => sessionWorkspace.onToggleCollapsed(),
  });
  if (definitions.some(({ available, slot }) => slot === "companion" && available)) {
    add("companion", {
      id: "session-companion",
      label: t("chat.rail.show"),
      icon: "spark",
      run: () => void panels.openSessionCompanion(""),
    });
  }
  if (!catalog) {
    for (const slot of ["subagents", "processes"] as const) {
      add(slot, {
        id: `session-${slot}`,
        label: t(slot === "subagents" ? "chat.subagentsPanel.title" : "chat.processesPanel.title"),
        icon: slot === "subagents" ? "bot" : "listTree",
        active: isVisible(slot),
        run: () => panels.requestBackgroundPanel(slot, "toggle"),
      });
    }
  }
  for (const { available, icon, label, slot } of definitions) {
    if (available && !represented.has(slot)) {
      add(slot, {
        id: `panel-${slot}`,
        label,
        icon,
        active: isVisible(slot),
        run: () => (isVisible(slot) ? closePanelSlot(slot) : openPanelSlot(slot)),
      });
    }
  }
  return actions;
}

export type HeaderPanelDestinations = {
  /** A panel fills the main area in place of the conversation. */
  readonly main: boolean;
  readonly side: boolean;
  /** The controls of the dashboard belong in this header. */
  readonly dashboard: boolean;
};

/** Which areas of the pane have a header of their own for the panel they show. */
export function headerPanelDestinations(
  core: PaneCore,
  panels: PanePanels,
): HeaderPanelDestinations {
  const layout = panels.layout();
  const desktop =
    panels.sessionPresentation() === "desktop" &&
    !core.inputs.compact() &&
    !core.inputs.subagentReader();
  const mainPanel = sidebarMainPanel(layout);
  const sidePanel = sidebarActivePanel(layout);
  const main =
    desktop &&
    Boolean(
      mainPanel &&
      mainPanel.slot !== "conversation" &&
      isSidebarSlotVisible(layout, mainPanel.slot),
    );
  const side =
    desktop &&
    layout.open === true &&
    (!layout.expanded || layout.expandedSide === true) &&
    !isSidebarNewTabActive(layout) &&
    Boolean(sidePanel);
  return {
    main,
    side,
    dashboard:
      (main && mainPanel?.slot === "dashboard") ||
      (side && sidePanel?.slot === "dashboard") ||
      (panels.usesMobileHost() && isSidebarSlotVisible(layout, "dashboard")),
  };
}
