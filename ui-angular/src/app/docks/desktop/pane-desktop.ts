import type { Provider } from "@angular/core";
import { lazyPaneView } from "../../chat/side-panel/region/sidebar-panel";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../shared/content-views/lazy-component";

/**
 * Hands the remote desktop to the chat panes, which load its code when they first show it. Import
 * it from this file: the panel itself would then load together with the page.
 */
export function provideChatDesktopPanel(): Provider {
  const panel = lazyComponent(() =>
    import("./pane-desktop-panel").then((module) => module.PaneDesktopPanel),
  );
  const source: PanePanelViewSource = {
    slot: "desktop",
    view: (data) => lazyPaneView(panel, { data }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}
