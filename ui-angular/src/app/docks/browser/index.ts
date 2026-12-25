/**
 * What the rest of the application uses. `provideChatBrowserPanel` (pane-browser.ts),
 * `app-shell-browser` (shell-browser.ts) and `app-focus-browser` (focus-browser.ts) are not here,
 * so that importing them does not load the panel: import those from their own files.
 */
export {
  createBrowserPanel,
  type BrowserController,
  type BrowserPanel,
  type BrowserPanelElement,
  type BrowserPanelInputs,
  type BrowserPanelOptions,
} from "./browser-panel";
export { BrowserPanelHost, type BrowserPanelComponentInputs } from "./browser-panel-host";
export { createShellBrowser, type ShellBrowserPart } from "./registration";
