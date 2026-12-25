import { ChangeDetectionStrategy, Component, computed, input, type Provider } from "@angular/core";
import { lazyPaneView } from "../../chat/side-panel/region/sidebar-panel";
import { PaneViewOutlet } from "../../chat/side-panel/region/pane-view-outlet";
import {
  PANE_PANEL_VIEWS,
  type PanePanelData,
  type PanePanelViewSource,
} from "../../pages/chat/panels/panel-views";
import { type LazyComponent, lazyComponent } from "../../shared/content-views/lazy-component";
import { paneTerminalInputs } from "./registration";
import { createTerminalOpeningInput } from "./substitutes/terminal-restore-input";

/**
 * The terminal of a chat pane, whose code loads when the pane first shows it. It notices from the
 * start whether the person goes on writing: the terminal then does not take the focus.
 */
@Component({
  selector: "app-pane-terminal",
  imports: [PaneViewOutlet],
  template: `<ng-container [appPaneView]="view()" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneTerminal {
  readonly data = input.required<PanePanelData>();
  readonly source = input.required<LazyComponent<unknown>>();

  private readonly openingInput = createTerminalOpeningInput();
  protected readonly view = computed(() =>
    lazyPaneView(this.source(), { inputs: paneTerminalInputs(this.data(), this.openingInput) }),
  );
}

/**
 * Hands the terminal to the chat panes. Import it from this file: index.ts also has the panel
 * itself, which would then load together with the page.
 */
export function provideChatTerminalPanel(): Provider {
  const panel = lazyComponent(() =>
    import("./terminal-panel-host").then((module) => module.TerminalPanelHost),
  );
  const source: PanePanelViewSource = {
    slot: "terminal",
    view: (data) => ({ component: PaneTerminal, inputs: { data, source: panel } }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}
