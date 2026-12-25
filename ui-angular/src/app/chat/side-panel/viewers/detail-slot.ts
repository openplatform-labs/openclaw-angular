import { computed, type Signal } from "@angular/core";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import { selectedChatSessionRow } from "@ui/pages/chat/chat-state-route.ts";
import { assistantMediaPolicyKey } from "@ui/pages/chat/components/chat-message-media.ts";
import {
  captureSessionWorkspaceNavigation,
  clearWorkspaceTimer,
  getSessionWorkspace,
  isCurrentSessionWorkspace,
  loadSessionWorkspace,
  selectSessionWorkspacePreview,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { openSessionWorkspaceFile } from "@ui/pages/chat/components/chat-session-workspace.ts";
import type {
  FileReaderView,
  ToolOutputSidebarContent,
  WorkspaceFileLinkTarget,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import type { DetailPanelProps } from "./detail-panel";

/** Opens a file of the workspace in one view. A newer navigation or connection wins. */
export async function openSessionWorkspaceFileView(
  state: SessionWorkspaceHost,
  path: string,
  view: FileReaderView,
): Promise<void> {
  const workspace = getSessionWorkspace(state);
  const { client, connectionEpoch } = state;
  const order = (workspace.navigationOrder ?? 0) + 1;
  workspace.navigationOrder = order;
  const preview = await openSessionWorkspaceFile(state, { path }, undefined, "exact");
  if (
    !preview ||
    !state.connected ||
    state.client !== client ||
    state.connectionEpoch !== connectionEpoch ||
    !isCurrentSessionWorkspace(state, workspace) ||
    workspace.navigationOrder !== order ||
    workspace.activePreviewId !== preview.id ||
    !workspace.previews.includes(preview) ||
    preview.content.kind !== "file"
  ) {
    return;
  }
  const file = preview.content;
  const navigation = { view: { file, view } };
  preview.navigation = navigation;
  preview.navigationOrder = order;
  file.navigation = navigation;
  workspace.previews = [...workspace.previews];
  sessionWorkspaceForHost(state).publish();
}

/** Shows the folder of a file in the file tree and marks the file. */
export function revealSessionWorkspaceFile(state: SessionWorkspaceHost, path: string): void {
  const workspace = getSessionWorkspace(state);
  clearWorkspaceTimer(workspace);
  const normalizedPath = path.replaceAll("\\", "/");
  const separator = normalizedPath.lastIndexOf("/");
  workspace.browserPath = separator > 0 ? normalizedPath.slice(0, separator) : "";
  workspace.browserSearch = "";
  workspace.filter = "all";
  if (workspace.tree) {
    workspace.tree.treeVisible = true;
    workspace.tree.searchOpen = false;
  }
  workspace.catalogNavigation = captureSessionWorkspaceNavigation(workspace);
  selectSessionWorkspacePreview(state, null);
  workspace.activeId = `file:${path}`;
  loadSessionWorkspace(state, workspace, true);
  sessionWorkspaceForHost(state).publish();
}

export type DetailSlotView =
  | { readonly kind: "loading" }
  | { readonly kind: "unavailable"; readonly message: string; readonly permission: boolean }
  /** `chat/tools/output` shows it. */
  | { readonly kind: "tool-output"; readonly content: ToolOutputSidebarContent }
  /** Input for `createDetailPanel`. */
  | { readonly kind: "panel"; readonly props: DetailPanelProps };

/** Connects the detail viewer to the chat page and the session workspace. */
export function createDetailSlot(props: () => ChatDetailSlotProps): Signal<DetailSlotView> {
  const runtime = computed(() => {
    const { chat } = props();
    return {
      sessionKey: chat.sessionKey,
      agentId: chat.currentAgentId ?? chat.fullMessageAgentId,
      policyKey: assistantMediaPolicyKey(chat.selectedSession, chat.mediaPolicyEpoch),
      authToken: chat.assistantAttachmentAuthToken,
      connectionEpoch: chat.connectionEpoch,
      resourceBasePath: chat.resourceBasePath,
      resolveArtifactDownload: chat.resolveArtifactDownload,
    };
  });
  const source = computed(() => props().content);
  const showWorkspace = () => {
    const { host, onWorkspaceIntent } = props();
    if (host.connected && host.client) {
      onWorkspaceIntent?.();
    }
  };
  /** Keeps one object for each selection, because the panel treats a new object as new content. */
  const content = computed(() => {
    const value = source();
    if (value.kind === "tool-output" || value.kind === "loading" || value.kind === "unavailable") {
      return null;
    }
    if (value.kind !== "session-diff") {
      return value;
    }
    const { openFile } = value;
    return {
      ...value,
      presentation: {
        ...value.presentation,
        openFileView:
          value.presentation?.openFileView ??
          (openFile
            ? (path: string, view: FileReaderView) => {
                const { host } = props();
                if (value.owner === getSessionWorkspace(host)) {
                  void openSessionWorkspaceFileView(host, path, view);
                  showWorkspace();
                }
              }
            : undefined),
        get onOpenMobilePage() {
          return props().onOpenMobilePage ?? value.presentation?.onOpenMobilePage;
        },
      },
      openFile: openFile
        ? (path: string) => {
            const result = openFile(path);
            showWorkspace();
            return result;
          }
        : undefined,
    };
  });

  return computed((): DetailSlotView => {
    const selection = source();
    if (selection.kind === "loading") {
      return { kind: "loading" };
    }
    if (selection.kind === "unavailable") {
      const { message, permission } = selection;
      return { kind: "unavailable", message, permission: permission === true };
    }
    if (selection.kind === "tool-output") {
      return { kind: "tool-output", content: selection };
    }
    const current = props();
    const { chat, host } = current;
    const filePresentation = current.filePresentation ?? current.presentation;
    return {
      kind: "panel",
      props: {
        content: content(),
        attachmentRuntime: runtime(),
        attachmentChat: chat,
        onScrollPortRef: chat.onScrollPortRef,
        panelPresentation: current.presentation,
        panelActive: current.active ?? true,
        filePresentation,
        filePresented: current.active ?? true,
        fileBack: current.fileBack,
        fileWorkspace: current.fileWorkspace,
        onFileInteraction: current.onFileInteraction,
        onFileDraftChange: current.onFileDraftChange,
        fileNavigation: selection.kind === "file" ? (selection.navigation ?? null) : null,
        execNode: selectedChatSessionRow(host)?.execNode ?? null,
        basePath: chat.basePath ?? "",
        canvasPluginSurfaceUrl: host.canvasPluginSurfaceUrl,
        embedSandboxMode: host.embedSandboxMode,
        allowExternalEmbedUrls: host.allowExternalEmbedUrls,
        embedded: true,
        onOpenWorkspaceFile: (target: WorkspaceFileLinkTarget) => {
          void openSessionWorkspaceFile(
            host,
            target,
            filePresentation === "desktop" ? "preview" : undefined,
          );
          showWorkspace();
        },
        onOpenSessionLink: chat.onOpenSessionLink,
        onBrowseFiles: current.onBrowseFiles,
        onRevealInWorkspace: (path: string) => {
          revealSessionWorkspaceFile(host, path);
          host.updateSidebarLayout(openSlot(host.sidebarLayout, "workspace"));
          current.onWorkspaceIntent?.();
        },
        onOpenImage: (item) => host.handleOpenImage(item, host.beginImageOpen()),
      },
    };
  });
}

/** The slot that a close command of the panel closes. */
export const detailCloseSlot = (content: ChatDetailSlotProps["content"]): "workspace" | "detail" =>
  content.kind === "attachment" ? "workspace" : "detail";
