import type { Provider } from "@angular/core";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import type { FileViewer } from "../files/file-viewer";
import { lazyPaneView } from "../region/sidebar-panel";

/**
 * Hands the viewers of tool results, images, attachments and diffs to the chat panes. Their code
 * loads when the panel is first shown.
 *
 *     provideDetailPanel(), provideSessionFilesPanel(detailFileViewer)
 */
export function provideDetailPanel(): Provider {
  const panel = lazyComponent(() =>
    import("./detail-pane-panel").then((module) => module.DetailPanePanel),
  );
  const source: PanePanelViewSource = {
    slot: "detail",
    view: (data) => lazyPaneView(panel, { data }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}

/** Draws an open file of the files panel with the same viewers. */
export const detailFileViewer: FileViewer = {
  component: lazyComponent(() =>
    import("./chat-detail-slot").then((module) => module.ChatDetailSlot),
  ),
  inputs: (props) => ({ props }),
};
