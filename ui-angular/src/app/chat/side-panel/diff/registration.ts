import type { Provider } from "@angular/core";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { lazyPaneView } from "../region/sidebar-panel";

/** Hands the discussion of the session to the chat panes. Its code loads with the first use. */
export function provideSessionDiscussionPanel(): Provider {
  const panel = lazyComponent(() =>
    import("./session-discussion-pane").then((module) => module.SessionDiscussionPane),
  );
  const source: PanePanelViewSource = {
    slot: "discussion",
    view: (data) => lazyPaneView(panel, { data }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}
