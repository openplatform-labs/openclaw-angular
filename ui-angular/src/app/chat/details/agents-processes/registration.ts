import type { Provider, Type } from "@angular/core";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { lazyPaneView } from "../../side-panel/region/sidebar-panel";
import { SUBAGENT_PANE } from "./subagent-pane";

/**
 * Hands the panels for processes and subagents to the chat panes. Their code loads with the first
 * use. `loadPane` loads the component of `<openclaw-chat-pane>`, in which a subagent is read:
 *
 *     provideBackgroundPanels(() => import("./chat-pane").then((file) => file.ChatPane))
 */
export function provideBackgroundPanels(loadPane: () => Promise<Type<unknown>>): Provider[] {
  const processes = lazyComponent(() =>
    import("./background-panes").then((file) => file.ProcessesPane),
  );
  const subagents = lazyComponent(() =>
    import("./background-panes").then((file) => file.SubagentsPane),
  );
  const sources: PanePanelViewSource[] = [
    { slot: "processes", view: (data) => lazyPaneView(processes, { data }) },
    { slot: "subagents", view: (data) => lazyPaneView(subagents, { data }) },
  ];
  return [
    { provide: SUBAGENT_PANE, useValue: lazyComponent(loadPane) },
    ...sources.map((useValue) => ({ provide: PANE_PANEL_VIEWS, multi: true, useValue })),
  ];
}
