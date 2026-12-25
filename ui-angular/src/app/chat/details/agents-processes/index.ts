/*
 * What works in the background of a session: its subagents and its processes.
 *
 * - `<openclaw-chat-processes-panel>` and `<openclaw-chat-subagents-panel>`: the panels.
 *   `provideBackgroundPanels` puts them into the side region of the chat panes.
 * - `<app-chat-details-processes>`, `<app-chat-details-subagents>` and, for a phone,
 *   `<app-chat-details-mobile-processes>`: the same in the details of the session.
 * - `<app-subagent-reader-header>`: the header of a pane that shows a subagent.
 */
export { ChatDetailsMobileProcesses } from "./chat-details-mobile-processes";
export {
  PROCESS_DETAILS_RETURN,
  type ProcessDetailsReturn,
  RestoreProcessDetailsFocus,
} from "./chat-details-process-return";
export { ChatDetailsProcessRow } from "./chat-details-process-row";
export { ChatDetailsProcesses } from "./chat-details-processes";
export { ChatDetailsSubagents } from "./chat-details-subagents";
export { ChatProcessesPanel } from "./chat-processes-panel";
export {
  createProcessesPresentation,
  isProcessesPresentationReady,
  runningProcesses,
} from "./chat-processes-presentation";
export {
  ChatSubagentMobileHeader,
  type ChatSubagentMobileStop,
} from "./chat-subagent-mobile-header";
export { SubagentReaderHeader } from "./chat-subagent-reader-header";
export { type ChatSubagentMobileItem, ChatSubagentsMobileList } from "./chat-subagents-mobile";
export { ChatSubagentsPanel } from "./chat-subagents-panel";
export { ChatSubagentsPanelDesktop } from "./chat-subagents-panel-desktop";
export { createSubagentsPresentation } from "./chat-subagents-presentation";
export { provideBackgroundPanels } from "./registration";
export { SUBAGENT_PANE } from "./subagent-pane";
