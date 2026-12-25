import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/** Short facts, each a `<dt>` with its `<dd>`, in one compact list. */
@Component({
  selector: "dl[appAgentFacts]",
  template: `<ng-content />`,
  host: { class: "settings-kv" },
  styleUrl: "./agent-facts.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentFacts {}
