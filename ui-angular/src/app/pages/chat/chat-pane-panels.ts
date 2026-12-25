import type { Provider } from "@angular/core";
import { provideBackgroundPanels } from "../../chat/details/agents-processes/registration";
import { providePaneContextPanel } from "../../chat/model-controls/context/chat-context-panel";
import { provideSessionDiscussionPanel } from "../../chat/side-panel/diff/registration";
import { provideSessionFilesPanel } from "../../chat/side-panel/files/registration";
import { detailFileViewer, provideDetailPanel } from "../../chat/side-panel/viewers/registration";
import { provideChatBrowserPanel } from "../../docks/browser/pane-browser";
import { provideChatDesktopPanel } from "../../docks/desktop/pane-desktop";
import { provideChatLinkReaderPanel } from "../../docks/link-reader/pane-link-reader";
import { provideChatTerminalPanel } from "../../docks/terminal/pane-terminal";
import { provideChatBoardPanel } from "../../shared/board/chat/pane-board";
import { providePluginPanels } from "../../shared/plugin-host/chat/registration";

/**
 * The panels that a chat pane can open beside its conversation, for a component that draws panes:
 * the chat page and Home in the assistant panel. Their code loads with the first use.
 */
export const provideChatPanePanels = (): Provider[] => [
  provideDetailPanel(),
  provideSessionFilesPanel(detailFileViewer),
  provideSessionDiscussionPanel(),
  providePaneContextPanel(),
  provideChatTerminalPanel(),
  provideChatBrowserPanel(),
  provideChatBoardPanel(),
  provideChatDesktopPanel(),
  provideChatLinkReaderPanel(),
  providePluginPanels(),
  provideBackgroundPanels(() =>
    import("./pane-view/chat-pane.component").then((module) => module.ChatPaneComponent),
  ),
];
