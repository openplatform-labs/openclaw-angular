import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  ensureSidebarConversation,
  promoteSidebarPanel,
  setSidebarDock,
  setSidebarExpanded,
  sidebarActivePanel,
  sidebarDock,
  sidebarMainPanel,
  toggleSidebarPanelExpanded,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { ChatQuickAction } from "../../tools/rich-cards/quick-action";
import type { ChatPaneLayoutMenuProps } from "./pane-header.types";

registerEnglishCatalog(registerChatSessionEnglish);

export type ChatPaneLayoutModel = ReturnType<typeof chatPaneLayoutModel>;

/**
 * What can be done with the panels and the split view of a pane now. Port of chatPaneLayoutModel in
 * ui/src/pages/chat/components/chat-header-panel-actions.tsx.
 */
export function chatPaneLayoutModel(props: ChatPaneLayoutMenuProps) {
  const { onLayoutChange, sidebarLayout: layout } = props;
  const side = layout && sidebarActivePanel(layout);
  const mainSlot = (layout && sidebarMainPanel(layout)?.slot) ?? "conversation";
  const mainDefinition = props.panelDefinitions?.find(({ slot }) => slot === mainSlot);
  const sideDefinition = props.panelDefinitions?.find(({ slot }) => slot === side?.slot);
  const split = layout?.open === true && !layout.expanded;
  const actions: ChatQuickAction[] = [];
  if (layout && onLayoutChange && (split || layout.expanded)) {
    actions.push({
      id: "focus",
      className: "chat-panel-focus",
      label: t(layout.expanded ? "chat.sidePanel.restore" : "chat.sidePanel.expand"),
      icon: layout.expanded ? "minimize" : "maximize",
      active: layout.expanded === true,
      onActivate: () =>
        onLayoutChange(
          setSidebarExpanded(ensureSidebarConversation(layout), layout.expanded !== true),
          { dashboardPresentation: "personal" },
        ),
    });
  }
  if (layout && onLayoutChange && split && side && mainDefinition && sideDefinition) {
    actions.push({
      id: "swap",
      className: "chat-panel-swap",
      label: t("chat.sidePanel.swap", { main: mainDefinition.label, side: sideDefinition.label }),
      icon: "arrowLeftRight",
      onActivate: () => onLayoutChange(promoteSidebarPanel(layout, side.id)),
    });
  }
  if (layout && onLayoutChange && side && sideDefinition && !layout.expanded && !props.narrow) {
    actions.push({
      id: "expand-side-panel",
      className: "side-panel__expand",
      label: t("chat.sidePanel.expandPanel", { panel: sideDefinition.label }),
      icon: "maximize",
      onActivate: () =>
        onLayoutChange(toggleSidebarPanelExpanded(layout, side.id), {
          dashboardPresentation: "personal",
        }),
    });
  }
  const { onCloseSidePanel, onToggleSidePanel } = props;
  if (side && sideDefinition && onCloseSidePanel) {
    actions.push({
      id: "close-side-panel",
      label: t("chat.sidebarColumns.close", { panel: sideDefinition.label }),
      icon: "x",
      onActivate: () => onCloseSidePanel(side.slot),
    });
  }
  if (onToggleSidePanel) {
    actions.push({
      id: "side-panel",
      className: "chat-side-panel-toggle",
      label: t(split ? "chat.sidePanel.minimize" : "chat.sidePanel.label"),
      icon: split ? "panelRightClose" : "panelRightOpen",
      active: split,
      onActivate: () => onToggleSidePanel(),
    });
  }
  actions.push(...(props.layoutMenuActions ?? []), ...paneActions(props));
  if (layout && onLayoutChange && !props.narrow && split) {
    for (const [dock, label, icon] of [
      ["left", "dockLeft", "panelLeftOpen"],
      ["right", "dockRight", "panelRightOpen"],
      ["bottom", "dockBottom", "panelBottomOpen"],
    ] as const) {
      actions.push({
        id: `dock-${dock}`,
        label: t(`chat.sidePanel.${label}`),
        icon,
        active: sidebarDock(layout) === dock,
        onActivate: () => onLayoutChange(setSidebarDock(layout, dock), { geometryOnly: true }),
      });
    }
  }
  const panelActions: readonly ChatQuickAction[] = props.panelMenuActions ?? [];
  return {
    actions: actions as readonly ChatQuickAction[],
    panelActions,
    allActions: [...actions, ...panelActions] as readonly ChatQuickAction[],
    mainHeaderLink: mainDefinition?.headerLink,
    sideHeaderLink: sideDefinition?.headerLink,
  };
}

/** Splitting and closing the pane itself. */
function paneActions(props: ChatPaneLayoutMenuProps): ChatQuickAction[] {
  const { onClosePane, onOpenSplitView, onSplitDown, onSplitRight, paneId } = props;
  const splits = !props.narrow;
  const rows = [
    [
      "open-split-view",
      "chat-open-split-view",
      "chat.splitView.open",
      "columns2",
      onOpenSplitView && (() => onOpenSplitView()),
    ],
    [
      "split-down",
      "chat-pane__split-down",
      "chat.splitView.splitDown",
      "panelBottomOpen",
      splits && onSplitDown && (() => onSplitDown(paneId)),
    ],
    [
      "split-right",
      "chat-pane__split-right",
      "chat.splitView.splitRight",
      "panelRightOpen",
      splits && onSplitRight && (() => onSplitRight(paneId)),
    ],
    [
      "close-pane",
      "chat-pane__close-pane",
      "chat.splitView.closePane",
      "x",
      onClosePane && (() => onClosePane(paneId)),
    ],
  ] as const;
  return rows.flatMap(([id, className, label, icon, onActivate]) =>
    onActivate
      ? [{ id, className, label: t(label), icon, disabled: props.actionsDisabled, onActivate }]
      : [],
  );
}
