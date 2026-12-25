import { InjectionToken } from "@angular/core";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";

/**
 * Views of other units inside a notice. Whoever owns the chat pane provides them. Without one, the
 * same facts appear as an ordinary notice.
 */
export type ChatNoticeNeighbours = {
  /**
   * The view of a plugin's notice (chat-plugin-notice-disclosure.tsx). Inputs `item`, `agentId`,
   * `sessionKey`, `presented`, and `fallback`, a TemplateRef with the ordinary notice.
   */
  readonly pluginNotice?: LazyComponent<unknown>;
  /** The card of a changed skill (chat-skill-learned-notice.tsx). Input `notice`. */
  readonly skillLearned?: LazyComponent<unknown>;
  /**
   * The plugin surface `run-failure-feedback` below a failed run. Input `feedback`, the props of
   * that surface.
   */
  readonly runFailureFeedback?: LazyComponent<unknown>;
};

export const CHAT_NOTICE_NEIGHBOURS = new InjectionToken<ChatNoticeNeighbours>(
  "chat notice neighbours",
  { providedIn: "root", factory: () => ({}) },
);
