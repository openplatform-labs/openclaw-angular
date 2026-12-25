/**
 * The review of a session's changes, and its discussion.
 *
 * - `SessionDiffPanel` (`openclaw-session-diff`) takes the props of `SidebarContent` with
 *   `kind: "session-diff"`, which `viewers/detail-slot` makes. Load it lazily.
 * - `provideSessionDiscussionPanel()` is in `./registration`, so that a page can name the
 *   discussion without loading it.
 */
export { ReviewFilename } from "./review-filename";
export { SessionDiffMenu } from "./session-diff-menu";
export type {
  SessionDiffMenuAction,
  SessionDiffMenuData,
  SessionDiffMenuDraft,
} from "./session-diff-menu-types";
export type {
  SessionDiffInputs,
  SessionDiffOwner,
  SessionDiffProps,
  SessionDiffScope,
  SessionDiffSyncData,
} from "./session-diff-model";
export { SessionDiffPanel } from "./session-diff-panel";
export { useSessionDiffStyles } from "./session-diff-styles";
export { SessionDiffSyncMobile } from "./session-diff-sync-mobile";
export { SessionDiffTree } from "./session-diff-tree";
export {
  type SessionDiscussionListener,
  type SessionDiscussionLoader,
  SessionDiscussionPanel,
} from "./session-discussion-panel";
