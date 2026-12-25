import type { Provider } from "@angular/core";
import { lazyPaneView } from "../../../chat/side-panel/region/sidebar-panel";
import {
  PANE_PANEL_VIEWS,
  type PanePanelViewSource,
} from "../../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../content-views/lazy-component";

/**
 * Hands the board to the chat panes, which load its code when they first show it. Import it from
 * this file: index.ts also has the board itself, which would then load together with the page.
 */
export function provideChatBoardPanel(): Provider {
  return {
    provide: PANE_PANEL_VIEWS,
    multi: true,
    useFactory: (): PanePanelViewSource => {
      const panel = lazyComponent(async () => (await import("./chat-board-panel")).ChatBoardPanel);
      return { slot: "dashboard", view: (data) => lazyPaneView(panel, { data }) };
    },
  };
}
