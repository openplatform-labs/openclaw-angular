import type { Provider } from "@angular/core";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { lazyPaneView } from "../region/sidebar-panel";
import { provideFileEditor } from "./file-editor-provider";
import { FILE_VIEWER, type FileViewer } from "./file-viewer";

/**
 * Hands the files of the session and their code editor to the chat panes. The code of the panel
 * loads when it is first shown, the editor with the first file. `viewer` draws an open file.
 */
export function provideSessionFilesPanel(viewer: FileViewer): Provider[] {
  const panel = lazyComponent(() =>
    import("./session-files-panel").then((module) => module.SessionFilesPanel),
  );
  const source: PanePanelViewSource = {
    slot: "workspace",
    view: (data) => lazyPaneView(panel, { data }),
  };
  return [
    { provide: PANE_PANEL_VIEWS, multi: true, useValue: source },
    { provide: FILE_VIEWER, useValue: viewer },
    provideFileEditor(),
  ];
}
