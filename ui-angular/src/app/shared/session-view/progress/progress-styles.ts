import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/** The styles of the progress card, in the order of the source: later rules win over earlier. */
@Component({
  selector: "app-session-progress-styles",
  template: "",
  styleUrls: [
    "./styles/progress-card.css",
    "./styles/composer-progress.css",
    "./styles/task-progress-details.css",
    "./styles/task-progress-plan.css",
  ],
  // Plugins, boards and the panel of the chat restyle these classes.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionProgressStyles {}
