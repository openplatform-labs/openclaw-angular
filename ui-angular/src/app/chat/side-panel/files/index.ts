/*
 * The files of a session: the logic, and the views on top of it.
 *
 * - `<openclaw-chat-files-panel>`: file browser and open files. In a chat pane it comes through
 *   `provideSessionFilesPanel(viewer)` of ./registration, which loads the rest on demand.
 * - `<app-session-workspace-rail>`: the file browser alone, for desktop, phone and plain lists.
 * - `<app-workspace-breadcrumb>`, `<app-workspace-filename>`: a path and a name that fit their place.
 * - `<app-file-disclosure>`: content that opens and closes with a change of height.
 * - `<app-chat-outputs-desktop>`, `<app-chat-outputs-mobile>`: what the agent made.
 * - `useSessionPanelRailStyles()`: the classes `session-panel-rail*` for the bar of a panel.
 * - `provideFileEditor()` for FILE_EDITOR: the code editor, which `provideSessionFilesPanel` has.
 */
export * from "./chat-files-panel";
export * from "./chat-outputs";
export * from "./chat-outputs-view";
export * from "./desktop-workspace-contents";
export * from "./directory-branch";
export * from "./file-disclosure";
export * from "./file-editor-provider";
export * from "./file-viewer";
export type { RenderDetail } from "./files-page";
export * from "./files-panel";
export * from "./hosted-tabs";
export * from "./mobile-workspace-contents";
export * from "./preview-page";
export { RailRow } from "./rail-row";
export * from "./row-window";
export * from "./session-workspace";
export * from "./session-workspace-rail";
export {
  useSessionPanelRailStyles,
  useWorkspaceMobileStyles,
  useWorkspaceStyles,
} from "./side-file-styles";
export * from "./transcript-attachment-row";
export * from "./transcript-attachments";
export * from "./workspace-breadcrumb";
export * from "./workspace-breadcrumb-view";
export * from "./workspace-catalog";
export * from "./workspace-choices";
export { WorkspaceFilename } from "./workspace-filename";
export * from "./workspace-mobile-catalog";
export { createWorkspaceRead, type WorkspaceRead } from "./workspace-read";
export * from "./workspace-row";
export { WorkspaceRows } from "./workspace-rows";
export { WorkspaceActivity, WorkspaceTileBody } from "./workspace-tile-body";
