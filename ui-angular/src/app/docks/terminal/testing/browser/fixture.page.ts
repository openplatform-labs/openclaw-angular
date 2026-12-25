import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TerminalPage } from "../../../../pages/terminal/terminal.page";

/** Test support only: the terminal page, with room for the dock of the shell under it. See terminal.mjs. */
@Component({
  selector: "app-terminal-browser-fixture",
  imports: [TerminalPage],
  template: `<openclaw-terminal-page [routeId]="routeId()" />`,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      width: 100%;
      min-height: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TerminalBrowserFixture {
  readonly routeId = input.required<string>();
}
