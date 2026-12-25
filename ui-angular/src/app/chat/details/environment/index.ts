/*
 * What a session works on and where: the environment, pull requests, automations and what is
 * going on.
 *
 * - `<app-chat-details-environment>`: computer, branch and changes as a section of the details.
 * - `<app-chat-details-environment-mobile>`: the same in the details on a phone.
 * - `<openclaw-chat-summary-automations>`: the automations of the session, as a section.
 * - `<app-session-automation-mobile-list>`: all of them, as a page on a phone.
 * - `<app-chat-machine>`: the page about the computer on a phone (`machinePage` of the header).
 * - `<app-chat-activity-pills>`: the strip above the composer of a phone and on the home page.
 *
 * The dialog that asks before a computer is stopped is in shared/session-actions, and the notice
 * about files that changed on both sides is `WorkspaceConflictTranscriptMessage` in
 * chat/messages/bubble.
 */
export { ChatActivityPills } from "./chat-activity-pills";
export { SessionAutomationMobileList } from "./chat-automation-mobile";
export { ChatDetailsEnvironment } from "./chat-details-environment";
export { ChatDetailsEnvironmentMobile } from "./chat-details-environment-mobile";
export { EnvironmentChangeCounts, EnvironmentRow } from "./chat-environment-content";
export { ChatMachine } from "./chat-machine";
export { ChatSummaryAutomations } from "./chat-summary-automations";
export * from "./session-automation-inventory";
export {
  AutomationIcon,
  SessionAutomationActions,
  SessionAutomationError,
} from "./session-automation-parts";
