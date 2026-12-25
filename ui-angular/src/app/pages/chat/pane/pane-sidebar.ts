import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { canonicalUiSessionKeyForPersistence } from "@ui/lib/sessions/session-key.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import {
  clearSessionWorkspacePreviews,
  getSessionWorkspace,
  openSessionWorkspacePreview,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import {
  updateSidebarSessionActivePanel,
  updateSidebarSessionLayout,
} from "@ui/pages/chat/sidebar-layout-persistence.ts";
import {
  activatePanel,
  closeSlot,
  fitSidebarLayout,
  normalizeSidebarLayout,
  openSlot,
  sidebarDashboardPresentation,
  SIDEBAR_NARROW_BREAKPOINT_PX,
  type SidebarLayout,
} from "@ui/pages/chat/sidebar-layout.ts";

export type PaneSidebarHandlers = Pick<
  ChatPageHost,
  "updateSidebarLayout" | "updateSidebarActivePanel" | "handleOpenSidebar" | "handleCloseSidebar"
>;

const panelsOf = (layout: SidebarLayout) => layout.columns.flatMap((column) => column.panels);
const shows = (layout: SidebarLayout, slot: "desktop" | "browser") =>
  panelsOf(layout).some((panel) => panel.slot === slot);

/**
 * The side panels of one page state. The layout is stored per session. A panel that opened by
 * itself is not stored, and closing one keeps such panels closed for the session.
 */
export function createPaneSidebarHandlers(
  host: ChatPageHost,
  measureWidth: () => number,
): PaneSidebarHandlers {
  const transientResources = new Set<"desktop">();
  let transientScope = "";

  const updateSidebarLayout: ChatPageHost["updateSidebarLayout"] = (layout, options) => {
    const layoutKey = canonicalUiSessionKeyForPersistence(host, host.sessionKey);
    const scope = JSON.stringify([host.settings.gatewayUrl, layoutKey]);
    if (scope !== transientScope) {
      transientResources.clear();
      transientScope = scope;
    }
    let normalized = normalizeSidebarLayout(layout);
    const firstColumn = normalized.columns[0];
    if (layout.newTab && firstColumn) {
      normalized.newTab = { ...layout.newTab };
      if (layout.columns[0]?.activePanelId === layout.newTab.id) {
        firstColumn.activePanelId = layout.newTab.id;
      }
    }
    const previous = host.sidebarLayout;
    const automatic = options?.automaticResource;
    if (automatic && !shows(previous, automatic) && shows(normalized, automatic)) {
      transientResources.add(automatic);
    }
    for (const resource of transientResources) {
      const panel = panelsOf(normalized).find((entry) => entry.slot === resource);
      // The reader chose an environment in it, or closed it.
      if (!panel || panel.environmentId !== undefined) {
        transientResources.delete(resource);
      }
    }
    const retiring = options?.retireAutomaticResource;
    if (retiring && transientResources.has(retiring)) {
      normalized = closeSlot(normalized, retiring);
      transientResources.delete(retiring);
    }
    const persist = options?.persist !== false;
    const closed = (slot: "desktop" | "browser") =>
      shows(previous, slot) && !shows(normalized, slot);
    if (
      previous.resourceAutoOpenDismissed ||
      (persist && ((previous.open && !normalized.open) || closed("desktop") || closed("browser")))
    ) {
      normalized.resourceAutoOpenDismissed = true;
    }
    const presentation =
      options?.dashboardPresentation === "personal"
        ? sidebarDashboardPresentation(normalized)
        : undefined;
    if (presentation) {
      const row = selectedChatSessionRow(host);
      normalized.dashboardPresentationOverride =
        row && presentation === (row.boardPresentation ?? "split") ? null : presentation;
    }
    const pendingContent =
      host.sidebarContent?.kind === "loading" || host.sidebarContent?.kind === "unavailable";
    if (pendingContent && !panelsOf(normalized).some((panel) => panel.slot === "detail")) {
      host.sidebarContent = null;
    }
    host.sidebarLayout = normalized;
    if (!persist) {
      return;
    }
    let stored = normalized;
    for (const resource of transientResources) {
      stored = closeSlot(stored, resource);
    }
    host.settings = patchSettings({
      sidebarSessionLayouts: updateSidebarSessionLayout(
        loadSettings().sidebarSessionLayouts,
        layoutKey,
        stored,
        {
          geometryOnly: options?.geometryOnly,
          dashboardPresentationOverride: presentation
            ? normalized.dashboardPresentationOverride
            : undefined,
        },
      ),
    });
    normalized.dashboardPresentationOverride =
      host.settings.sidebarSessionLayouts?.[layoutKey]?.dashboardPresentationOverride;
  };

  const updateSidebarActivePanel = (id: string) => {
    const panelId = id.trim();
    if (!panelId || host.sidebarLayout.newTab?.id === panelId) {
      return;
    }
    const slot = panelsOf(host.sidebarLayout).find((panel) => panel.id === panelId)?.slot;
    if (slot === "desktop" && transientResources.has(slot)) {
      return;
    }
    host.settings = patchSettings({
      sidebarSessionActivePanels: updateSidebarSessionActivePanel(
        loadSettings().sidebarSessionActivePanels,
        canonicalUiSessionKeyForPersistence(host, host.sessionKey),
        panelId,
      ),
    });
  };

  /** Contents that open as a tab of the files panel; everything else opens in the detail panel. */
  const fileTabOf = (content: Parameters<ChatPageHost["handleOpenSidebar"]>[0]) => {
    if (content?.fileTab) {
      return content.fileTab;
    }
    if (content?.kind === "attachment") {
      const source = content.sourceIdentity ?? content.src ?? crypto.randomUUID();
      return { id: `attachment:${source}`, label: content.title };
    }
    return content?.kind === "file" ? { id: `file:${content.path}`, label: content.name } : null;
  };

  const handleOpenSidebar: ChatPageHost["handleOpenSidebar"] = (content) => {
    const fileTab = fileTabOf(content);
    if (fileTab && content) {
      const preview = openSessionWorkspacePreview(host, fileTab.id, fileTab.label, content);
      if (content.kind === "mcp-app" && preview.content.kind === "mcp-app") {
        preview.content = content;
        preview.label = fileTab.label;
        const workspace = getSessionWorkspace(host);
        workspace.previews = [...workspace.previews];
        sessionWorkspaceForHost(host).publish();
      }
    } else {
      host.sidebarContent = content;
    }
    if (content?.fileTab?.intent === "navigate") {
      return undefined;
    }
    const slot = fileTab ? "workspace" : "detail";
    let opened = openSlot(host.sidebarLayout, slot);
    const panel = panelsOf(opened).find((entry) => entry.slot === slot);
    if (panel) {
      opened = activatePanel(opened, panel.id);
    }
    const width = measureWidth();
    const fitted =
      width >= SIDEBAR_NARROW_BREAKPOINT_PX ? fitSidebarLayout(opened, width) : undefined;
    host.updateSidebarLayout(fitted ?? opened);
    if (panel) {
      host.updateSidebarActivePanel(panel.id);
    }
    return slot;
  };

  return {
    updateSidebarLayout,
    updateSidebarActivePanel,
    handleOpenSidebar,
    handleCloseSidebar: (slot) => {
      if (slot === "workspace") {
        clearSessionWorkspacePreviews(host);
      }
      host.updateSidebarLayout(closeSlot(host.sidebarLayout, slot));
    },
  };
}
