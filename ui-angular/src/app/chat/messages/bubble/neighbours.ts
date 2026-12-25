import { InjectionToken } from "@angular/core";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";

/**
 * Views of plugins inside and below a message. Whoever owns the plugin host provides them for the
 * chat pane. Without them a message shows its own content, and no plugin adds anything.
 */
export type MessageBubbleNeighbours = {
  /** Inputs of PluginInlineView: `block`, `sessionKey`, `agentId` and `presented`. */
  readonly pluginInlineView?: LazyComponent<unknown>;
  /**
   * The parts that plugins add to one message, as `openclaw-plugin-contributions` of ui/src shows
   * them. Inputs `kind: "message"`, `presented`, `sessionKey`, `agentId`, `messageId` and
   * `bindActionMenu: BindPluginActions`.
   */
  readonly pluginContributions?: LazyComponent<unknown>;
};

export const MESSAGE_BUBBLE_NEIGHBOURS = new InjectionToken<MessageBubbleNeighbours>(
  "message bubble neighbours",
  { providedIn: "root", factory: () => ({}) },
);
