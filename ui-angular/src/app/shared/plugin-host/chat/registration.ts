import type { Provider } from "@angular/core";
import {
  MESSAGE_BUBBLE_NEIGHBOURS,
  type MessageBubbleNeighbours,
} from "../../../chat/messages/bubble/neighbours";
import type { ChatNoticeNeighbours } from "../../../chat/messages/notices/notice-neighbours";
import { lazyPaneView } from "../../../chat/side-panel/region/sidebar-panel";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../content-views/lazy-component";

const panel = lazyComponent(() => import("./plugin-panel").then((module) => module.PluginPanel));
const bubble: MessageBubbleNeighbours = {
  pluginInlineView: lazyComponent(() =>
    import("./plugin-inline-view").then((module) => module.PluginInlineView),
  ),
  pluginContributions: lazyComponent(() =>
    import("../contributions/plugin-contributions").then((module) => module.PluginContributions),
  ),
};

/** The notices of plugins, for `provideChatTranscript({ notices })`. */
export const pluginNotices: ChatNoticeNeighbours = {
  pluginNotice: lazyComponent(() =>
    import("./plugin-notice").then((module) => module.PluginNotice),
  ),
  runFailureFeedback: lazyComponent(() =>
    import("./run-failure-feedback").then((module) => module.RunFailureFeedback),
  ),
};

/** What plugins show inside and below a message. For the `providers` of the chat pane. */
export function providePluginMessageViews(): Provider {
  return { provide: MESSAGE_BUBBLE_NEIGHBOURS, useValue: bubble };
}

/** Hands the panels of plugins to the chat panes. Their code loads with the first panel. */
export function providePluginPanels(): Provider {
  const source: PanePanelViewSource = {
    slot: "plugin",
    view: (data, slot) => lazyPaneView(panel, { data, slot }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}
