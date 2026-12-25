import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** Test support only: an empty page for the dock of the shell. See shell.mjs. */
@Component({
  selector: "app-terminal-shell-fixture",
  template: `<h1>Page</h1>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class TerminalShellFixture {
  readonly routeId = input.required<string>();
}
