import { computed, DestroyRef, inject, untracked, type Signal } from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PaneAttachmentCatalog } from "@ui/pages/chat/chat-pane-attachment-catalog.ts";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import {
  browseSessionWorkspacePreviewPath,
  pinSessionWorkspacePreview,
  requestCloseSessionWorkspacePreview,
  setSessionWorkspacePreviewDraft,
} from "@ui/pages/chat/components/chat-session-workspace-reader.ts";
import { selectSessionWorkspacePreview } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { sidebarMainPanel } from "@ui/pages/chat/sidebar-layout.ts";
import type { FilesPanelDetail, FilesPanelInput } from "../../../chat/side-panel/files";
import type { PanePanelData } from "./panel-views";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type WorkspacePanel = {
  /** Input of `createFilesPanel`. */
  readonly files: Signal<FilesPanelInput>;
  /** Input of the file catalogs. Undefined while the session has no files to show. */
  readonly workspace: Signal<SessionWorkspaceProps | undefined>;
  /** The file browser is on screen. */
  readonly catalogPresented: Signal<boolean>;
  /** Input of `createDetailSlot` for one page of the files panel. Create it once per page. */
  detail(page: () => FilesPanelDetail): Signal<ChatDetailSlotProps>;
};

/** The file that a page was opened for, also when it shows a rendering of that file. */
const fileOf = (content: SidebarContent) => {
  switch (content.kind) {
    case "file":
      return content;
    case "image":
    case "attachment":
    case "markdown":
      return content.file;
    default:
      return undefined;
  }
};

/**
 * Joins the files of the session with the panel that shows them. Call it in the injection context
 * of the view for the "workspace" slot. Source: ui/src/pages/chat/chat-pane-files-panel.tsx.
 */
export function createWorkspacePanel(data: PanePanelData): WorkspacePanel {
  const host = data.state;
  const attachments = new PaneAttachmentCatalog();
  inject(DestroyRef).onDestroy(() => attachments.dispose());

  const workspace = computed((): SessionWorkspaceProps | undefined => {
    const prepared = data.workspace;
    if (!prepared) {
      return undefined;
    }
    const props = createSessionWorkspaceProps(host, prepared);
    const source = data.workspaceAttachmentSource?.();
    return source ? { ...props, transcriptAttachments: attachments.read(source) } : props;
  });
  const presented = computed(() => {
    const pane = data.panePresentation ?? true;
    return typeof pane === "boolean" ? pane : pane.isPresented();
  });
  const visible = computed(() => data.workspacePresented.isPresented());
  const previewOf = (id: string | null) =>
    data.workspaceState.previews.find((preview) => preview.id === id);

  const files = computed((): FilesPanelInput => {
    const { previews, activePreviewId } = data.workspaceState;
    return {
      sessionKey: host.sessionKey,
      tabsInHeader: sidebarMainPanel(host.sidebarLayout)?.slot !== "workspace",
      previews: presented() ? previews : [],
      activeId: presented() ? activePreviewId : null,
      presentation: data.workspace?.presentation,
      treeVisible: data.workspace?.navigation?.treeVisible !== false,
      folderView: workspace()?.folderView === true,
      onSelect: (id) => untracked(() => selectSessionWorkspacePreview(host, id)),
      onClose: (id) => untracked(() => requestCloseSessionWorkspacePreview(host, id)),
    };
  });

  return {
    files,
    workspace,
    catalogPresented: computed(() => {
      const { activePreviewId } = data.workspaceState;
      return (
        visible() &&
        (data.workspace?.presentation === "desktop" ||
          activePreviewId === null ||
          previewOf(activePreviewId)?.catalogVisible === true)
      );
    }),
    detail(page) {
      const read = () => untracked(page);
      // The viewer reports its draft again to every new function, so they have to stay the same.
      const handlers = {
        onBrowseFiles: () => read().onBrowseFiles(),
        onFileInteraction: (file) => {
          const { content, previewId } = read();
          if (file === content) {
            untracked(() => pinSessionWorkspacePreview(host, previewId));
          }
        },
        onFileDraftChange: (draft) =>
          untracked(() => setSessionWorkspacePreviewDraft(host, read().previewId, draft)),
      } satisfies Partial<ChatDetailSlotProps>;
      return computed((): ChatDetailSlotProps => {
        const { content, previewId } = page();
        const presentation = data.workspace?.presentation;
        const showingFolder = previewOf(previewId)?.catalogVisible === true;
        const file = fileOf(content);
        const catalog = workspace();
        return {
          ...data.detail,
          ...handlers,
          content,
          active: visible() && data.workspaceState.activePreviewId === previewId && !showingFolder,
          filePresentation: presentation,
          fileBack:
            presentation === "mobile"
              ? {
                  label: t("chat.sidePanel.files"),
                  onBack: () => untracked(() => selectSessionWorkspacePreview(host, null)),
                }
              : undefined,
          fileWorkspace:
            file && (file.root || file.artifactId) && catalog
              ? {
                  path: file.path,
                  rootLabel: t("chat.workspaceFiles.root"),
                  sourceLabel: file.artifactId
                    ? t("chat.workspaceFiles.desktop.sessionFiles")
                    : undefined,
                  catalog,
                  showingFolder,
                  onBrowsePath: (path) =>
                    untracked(
                      () => void browseSessionWorkspacePreviewPath(host, read().previewId, path),
                    ),
                }
              : undefined,
        };
      });
    },
  };
}
