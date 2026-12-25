import { computed, signal, untracked, type WritableSignal } from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import type { PanelHostedTabsElement } from "@ui/components/panel-hosted-tabs.ts";
import type { AgentIdentity } from "@ui/lib/identity-avatar-view.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { SidebarPanel } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarNewTabActive,
  sidebarActivePanel,
  sidebarSidePanels,
  sidebarSideTabIds,
} from "@ui/pages/chat/sidebar-layout.ts";
import type { PanelTab } from "../../../shared/panel/tab-strip";
import {
  closeEmptyMobileHost,
  readRegionHostedTabs,
  sidebarPanelType,
  type RegionContext,
  type RegionHostedTab,
  type RegionRuntime,
} from "./region-context";

export type RegionTab = Omit<PanelTab, "icon"> & {
  /** The id of the panel. */
  readonly contentId: string;
  readonly hostedTab?: RegionHostedTab;
  readonly conversationAvatar?: AgentIdentity;
  readonly iconName?: IconName;
  readonly iconSvg?: string;
};

type HostedPanel = {
  readonly panel: SidebarPanel;
  readonly element: PanelHostedTabsElement;
  readonly tabs: readonly RegionHostedTab[];
};

/** The panels and the session that a close was started for. */
type CloseScope = {
  readonly closing: WritableSignal<boolean>;
  current(): boolean;
};

/**
 * The tabs of the side region: the panels of the layout, or the tabs that a panel publishes in
 * their place, and closing them. Source: SidebarRegionHeader. Closing waits for the panel, and
 * stops when another session took over in the meantime.
 */
export function createRegionTabs(context: RegionContext, runtime: RegionRuntime) {
  const { callbacks, layout, mobileHost, panelIdPrefix } = context;
  const desktop = computed(() => context.presentation() === "desktop");
  const mobileScope = computed(() => mobileHost()?.scopeKey);

  const captureScope = () => {
    const prefix = panelIdPrefix();
    const mobile = mobileScope();
    return () =>
      runtime.element.isConnected &&
      untracked(() => panelIdPrefix() === prefix && mobileScope() === mobile);
  };
  const closeScope = computed(
    (): CloseScope => ({ closing: signal(false), current: captureScope() }),
  );
  const closing = computed(() => closeScope().closing());
  let activeClose: CloseScope | undefined;

  const hostedPanelTabs = ({ panel, element, tabs }: HostedPanel, canRestore: boolean) =>
    tabs.map(
      (tab): RegionTab => ({
        id: `hosted:${panel.id}:${tab.id}`,
        domId: `${panelIdPrefix()}-tab-${encodeURIComponent(JSON.stringify([panel.id, tab.id]))}`,
        contentId: `${panelIdPrefix()}-${encodeURIComponent(panel.slot)}`,
        label: tab.label,
        title: tab.title || tab.label,
        hostedTab: tab,
        audio: tab.audio,
        statusLabel: tab.statusLabel,
        badge: tab.badge,
        className: tab.className,
        closeLabel: `${t("browser.closeTab")}: ${tab.label}`,
        closeDisabled: tab.closeDisabled,
        group: panel.id,
        draggable: false,
        reorderId: panel.id,
        onActivate:
          canRestore && tab.id === element.activeHostedTabId
            ? () => callbacks()?.togglePanelExpanded(panel.id)
            : tab.onActivate
              ? () => {
                  if (layout().columns[0]?.activePanelId !== panel.id) {
                    callbacks()?.activatePanel(panel.id);
                  }
                  tab.onActivate?.();
                }
              : undefined,
      }),
    );

  const panelTab = (panel: SidebarPanel, canRestore: boolean): RegionTab => {
    const { columns, expanded, expandedSide } = layout();
    const type = sidebarPanelType(context.panelDefinitions(), panel.slot);
    const conversationTab = context.conversationTab();
    const conversation =
      panel.slot === "conversation" && conversationTab?.label ? conversationTab : undefined;
    const label = (conversation ?? type).label;
    const fixed = desktop() && panel.slot === "conversation";
    const activatesExpansion = !desktop() && (panel.slot === "dashboard" || canRestore);
    const restores = expanded && expandedSide && columns[0]?.activePanelId === panel.id;
    return {
      id: panel.id,
      domId: `${panelIdPrefix()}-tab-${encodeURIComponent(panel.id)}`,
      contentId: `${panelIdPrefix()}-${encodeURIComponent(panel.slot)}`,
      label,
      title: activatesExpansion
        ? t(restores ? "chat.sidePanel.restore" : "chat.sidePanel.expandPanel", {
            panel: type.label,
          })
        : label,
      onActivate: activatesExpansion
        ? () => callbacks()?.togglePanelExpanded(panel.id)
        : undefined,
      conversationAvatar: conversation?.avatar,
      iconName: conversation ? undefined : type.icon,
      iconSvg: conversation ? undefined : type.iconSvg,
      closeLabel: t("chat.sidebarColumns.close", { panel: type.label }),
      closable: !fixed,
      draggable: !fixed,
    };
  };

  const state = computed(() => {
    runtime.hostedRevision();
    const current = layout();
    const column = current.columns[0];
    const sidePanels = sidebarSidePanels(current);
    // The conversation is the first tab of a wide pane and stays there.
    const panels = desktop()
      ? [
          ...sidePanels.filter((panel) => panel.slot === "conversation"),
          ...sidePanels.filter((panel) => panel.slot !== "conversation"),
        ]
      : sidePanels;
    const hostedPanels = panels.flatMap((panel): HostedPanel[] => {
      const element = readRegionHostedTabs(runtime, panel);
      return element ? [{ panel, element, tabs: [...element.hostedTabs] }] : [];
    });
    const order = sidebarSideTabIds(current);
    const chat = panels.find((panel) => panel.slot === "conversation");
    const tabIds = desktop() && chat ? [chat.id, ...order.filter((id) => id !== chat.id)] : order;
    const tabs = tabIds.flatMap((id): RegionTab[] => {
      if (id === current.newTab?.id) {
        return [
          {
            id,
            domId: `${panelIdPrefix()}-tab-new`,
            contentId: `${panelIdPrefix()}-new-tab`,
            label: t("browser.newTab"),
            closeLabel: t("chat.sidePanel.closeNewTab"),
            iconName: "plus",
          },
        ];
      }
      const panel = panels.find((entry) => entry.id === id);
      if (!panel) {
        return [];
      }
      const canRestore =
        !desktop() &&
        current.expanded === true &&
        current.expandedSide === true &&
        !context.sideFocusLocked() &&
        column?.activePanelId === panel.id;
      const hosted = hostedPanels.find((entry) => entry.panel.id === panel.id);
      return hosted?.tabs.length
        ? hostedPanelTabs(hosted, canRestore)
        : [panelTab(panel, canRestore)];
    });
    const active = sidebarActivePanel(current);
    const activeHosted = hostedPanels.find((entry) => entry.panel.id === active?.id);
    const hostedTabId = activeHosted?.element.activeHostedTabId;
    const activeId =
      isSidebarNewTabActive(current) && current.newTab
        ? current.newTab.id
        : activeHosted?.tabs.some((tab) => tab.id === hostedTabId)
          ? `hosted:${activeHosted.panel.id}:${hostedTabId}`
          : (active?.id ?? null);
    return { tabs, activeId, active, activeHosted, hostedPanels };
  });

  const resolveHostedTab = (id: string) => {
    for (const hosted of untracked(state).hostedPanels) {
      const prefix = `hosted:${hosted.panel.id}:`;
      const tabId = id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
      if (tabId !== undefined && hosted.tabs.some((tab) => tab.id === tabId)) {
        return { ...hosted, tabId };
      }
    }
    return null;
  };

  const settle = async () => {
    await runtime.updateComplete();
    runtime.refreshHostedTabs();
    await runtime.updateComplete();
  };
  const read = () => untracked(layout);
  const panels = () => read().columns[0]?.panels ?? [];
  const hasPanel = (id: string) => panels().some((panel) => panel.id === id);
  const closesEmptyPanel = () => untracked(desktop) || Boolean(untracked(mobileHost));

  async function closeHostedTab({
    panel,
    element,
    tabId,
  }: HostedPanel & { tabId: string }): Promise<boolean> {
    const current = untracked(captureScope);
    const closed = await element.closeHostedTab(tabId);
    if (closed === false || (closed === "verified" && !activeClose?.current()) || !current()) {
      return false;
    }
    await settle();
    if (!current()) {
      return false;
    }
    if (!hasPanel(panel.id)) {
      return true;
    }
    if (
      readRegionHostedTabs(runtime, panel) !== element ||
      element.hostedTabs.some((tab) => tab.id === tabId)
    ) {
      return false;
    }
    if (closesEmptyPanel() && element.hostedTabs.length === 0) {
      untracked(callbacks)?.closeSlot(panel.slot);
      await settle();
    }
    return true;
  }

  async function closeTab(id: string): Promise<boolean> {
    const current = untracked(captureScope);
    if (!current()) {
      return false;
    }
    if (id === read().newTab?.id) {
      untracked(callbacks)?.newTab?.close();
      await settle();
      return current() && read().newTab?.id !== id;
    }
    const hosted = resolveHostedTab(id);
    if (hosted) {
      return closeHostedTab(hosted);
    }
    const panel = panels().find((entry) => entry.id === id);
    if (!panel) {
      return true;
    }
    if (untracked(desktop) && panel.slot === "conversation") {
      return false;
    }
    untracked(callbacks)?.closeSlot(panel.slot);
    await settle();
    return !hasPanel(panel.id);
  }

  /** One after the other, since a panel can ask before it closes a tab. Stops at the first no. */
  async function closePanels(current: () => boolean): Promise<boolean> {
    const open = sidebarSidePanels(read()).filter((panel) => panel.slot !== "conversation");
    for (const panel of open) {
      if (!current()) {
        return false;
      }
      if (!hasPanel(panel.id)) {
        continue;
      }
      for (const tab of [...(readRegionHostedTabs(runtime, panel)?.hostedTabs ?? [])]) {
        if (!(await closeTab(`hosted:${panel.id}:${tab.id}`))) {
          return false;
        }
      }
      if (
        hasPanel(panel.id) &&
        (readRegionHostedTabs(runtime, panel)?.hostedTabs.length || !(await closeTab(panel.id)))
      ) {
        return false;
      }
    }
    return current();
  }

  return {
    desktop,
    state,
    /** All tabs are being closed. */
    closing,
    /** The controls of the panel on screen, for the end of the header. */
    hostedActions: computed(() => {
      const { active, activeHosted } = state();
      const sheet = Boolean(mobileHost());
      const drawsItsOwn =
        ((desktop() || sheet) && active?.slot === "workspace") ||
        (sheet && active?.slot === "terminal");
      return drawsItsOwn ? undefined : activeHosted?.element.hostedActions;
    }),
    select(id: string, event: MouseEvent | KeyboardEvent): void {
      const hosted = resolveHostedTab(id);
      if (!hosted) {
        callbacks()?.activatePanel(id);
        return;
      }
      if (layout().columns[0]?.activePanelId !== hosted.panel.id) {
        callbacks()?.activatePanel(hosted.panel.id);
      }
      hosted.element.selectHostedTab(hosted.tabId, event);
    },
    /** The button of a tab. In the sheet the last tab takes the sheet with it. */
    async close(id: string): Promise<void> {
      const scopeKey = untracked(mobileScope);
      if (!untracked(closing) && (await closeTab(id))) {
        untracked(() => closeEmptyMobileHost(context, scopeKey));
      }
    },
    async closeAll(): Promise<void> {
      const scope = untracked(closeScope);
      if (activeClose?.current() || !scope.current() || !untracked(callbacks)?.newTab) {
        return;
      }
      activeClose = scope;
      scope.closing.set(true);
      try {
        if (await closePanels(() => scope.current())) {
          untracked(callbacks)?.newTab?.finishCloseAll();
        }
      } catch (error) {
        showToast({ severity: "error", message: formatUiError(error) });
      } finally {
        if (activeClose === scope) {
          activeClose = undefined;
        }
        if (scope.current()) {
          scope.closing.set(false);
        }
      }
    },
    move(sourceId: string, targetId: string, placement: "before" | "after"): void {
      const chatId = panels().find((panel) => panel.slot === "conversation")?.id;
      if (desktop() && (sourceId === chatId || (targetId === chatId && placement === "before"))) {
        return;
      }
      callbacks()?.reorderPanel(sourceId, targetId, placement);
    },
  };
}

export type RegionTabs = ReturnType<typeof createRegionTabs>;
