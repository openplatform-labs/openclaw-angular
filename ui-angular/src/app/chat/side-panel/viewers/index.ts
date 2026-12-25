/**
 * The detail panel of a chat: files with their editor, images, attachments, canvas documents,
 * diffs, MCP apps and rendered text.
 *
 * - The chat page gets it with `provideDetailPanel()` and `provideSessionFilesPanel(detailFileViewer)`,
 *   which brings the code editor. Import from `./registration` there, so that the views stay lazy.
 * - `ChatDetailPanel` alone shows one content without a session, for example an attachment of the
 *   new session page. Load it with `import("…/viewers/chat-detail-panel")`.
 * - `FileDraftReviewHost` asks about edited files before a reload. Place it once in the app.
 * - MCP apps come through `MCP_APP_VIEWS`.
 */
export * from "./attachment-download";
export * from "./attachment-preview";
export * from "./canvas-preview";
export { ChatDetailPanel, DETAIL_PANEL_CLOSE_EVENT } from "./chat-detail-panel";
export { ChatDetailSlot } from "./chat-detail-slot";
export * from "./detail-panel";
export * from "./detail-slot";
export * from "./file-actions";
export { FileActionMenu, FileSessionMenu } from "./file-action-menu";
export { FileDraftReviewHost } from "./file-draft-review-host";
export type { FileEditSession, FileSaveNotice } from "./file-edit-session";
export * from "./file-editor";
export { SidebarFileMobileImageControls, SidebarFileMobileRail } from "./file-mobile-controls";
export type {
  FilePresentation,
  FileReadingMode,
  FileSearch,
  MobileFileFindCloseReason,
} from "./file-presentation";
export * from "./file-session-attachment";
export * from "./hosted-app-tab";
export * from "./image-view";
export { MCP_APP_VIEWS, type McpAppViews } from "./mcp-app-views";
export { detailFileViewer, provideDetailPanel } from "./registration";
export * from "./search-dismissal";
export {
  sidebarMarkdownOptions,
  type SidebarDownload,
  type SidebarNavigation,
  type SidebarView,
} from "./sidebar-content";
export * from "./workspace-audio";
