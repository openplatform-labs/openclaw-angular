/**
 * What the rest of the application uses. `app-shell-link-reader` (shell-link-reader.ts),
 * `provideChatLinkReaderPanel` (pane-link-reader.ts) and the providers of link previews
 * (hovercard/) are not here, so that importing them does not load the panel: import those from
 * their own files.
 */
export {
  LinkReaderPanelHost,
  type LinkReaderPanelComponentInputs,
} from "./panel/link-reader-panel-host";
export type { LinkReaderPanelElement } from "./panel/link-reader-panel";
export type { LinkReaderPanelInputs, ScrollPortRef } from "./panel/panel-inputs";
export { createTranscriptLinkPreviews, paneLinkReaderInputs } from "./registration";
export { createShellLinkReader, type ShellLinkReaderPart } from "./shell-registration";
