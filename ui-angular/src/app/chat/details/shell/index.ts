/*
 * The details of a session.
 *
 * - `<openclaw-chat-details>`: the button and the panel, docked beside the conversation, over it,
 *   or in the sheet of a phone. `<app-pane-details>` connects it to the chat pane that it is in.
 * - `<openclaw-chat-details-session>` and `<openclaw-chat-details-progress>`: its two halves.
 * - `<app-chat-pane-mobile-people>` and `<app-chat-mobile-people-grid>`: the people of a session in
 *   the header of a phone (`peoplePage` and `peopleGrid`).
 * - `<app-chat-details-goal>`: the goal as a page on a phone.
 *
 * `preloadChatDetails` loads the code before the details open.
 */
export { ChatDetails } from "./chat-details";
export {
  DESKTOP_DETAILS_CONTENT,
  ReportDesktopDetailsContent,
} from "./chat-details-content-presence";
export { ChatDetailsDesktopSection, DetailsSectionContent } from "./chat-details-desktop-section";
export { ChatDetailsGoal, type ChatDetailsGoalBinding } from "./chat-details-goal";
export { preloadChatDetails } from "./chat-details-loader";
export type {
  ChatDetailsMobileHostContent,
  MobileDetailsBindings,
} from "./chat-details-mobile-host-content";
export type { ChatDetailsProgress } from "./chat-details-progress";
export type { ChatDetailsSession } from "./chat-details-session";
export { ChatMobilePeopleBody, ChatPaneMobilePeople } from "./chat-mobile-people";
export { ChatMobilePeopleGrid } from "./chat-mobile-people-grid";
export { PaneDetails } from "./pane-details";
