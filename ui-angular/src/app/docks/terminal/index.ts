/**
 * What the rest of the application uses. `provideChatTerminalPanel` (pane-terminal.ts),
 * `app-shell-terminal` (shell-terminal.ts) and `app-focus-terminal` (focus-terminal.ts) are not
 * here, so that importing them does not load the panel: import those from their own files.
 */
export { TerminalPanelHost } from "./terminal-panel-host";
export { TerminalPanelView } from "./terminal-panel-view";
export { createTerminalOpeningInput } from "./substitutes/terminal-restore-input";
export {
  focusTerminalInputs,
  paneTerminalInputs,
  provideTerminalPanePanel,
  createShellTerminal,
  type ShellTerminal,
  type TerminalPanelComponentInputs,
} from "./registration";
export {
  TERMINAL_RENDERER,
  type TerminalColorQueries,
  type TerminalColorQueryOptions,
  type TerminalController,
  type TerminalControllerOptions,
  type TerminalEmulator,
  type TerminalRenderer,
  type TerminalSessionTab,
} from "./renderer";
export {
  createTerminalPanel,
  type TerminalPanel,
  type TerminalPanelElement,
  type TerminalPanelInputs,
  type TerminalPanelOptions,
  type TerminalPanelView as TerminalPanelViewState,
  type TerminalRouteTarget,
} from "./terminal-panel";
export { createTerminalPresentation, type TerminalPresentation } from "./terminal-presentation";
export type { TerminalSessionRow, TerminalStripTab, TerminalUploadCard } from "./view-model";
