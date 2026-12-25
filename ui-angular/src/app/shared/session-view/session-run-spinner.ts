import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/** `<span class="session-run-spinner" aria-hidden="true"></span>`: brings the styles of the class. */
@Component({
  selector: ".session-run-spinner",
  template: "",
  styleUrl: "./styles/session-run-spinner.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionRunSpinner {}
