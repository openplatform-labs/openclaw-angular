import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { AgentScopeControl } from "../../../shared/identity/agent-scope-control";
import { UsagePageStore } from "../state/usage-page.store";

/** Limits the report to one agent, also to one that only the report still knows. */
@Component({
  selector: "app-usage-agent-scope",
  imports: [AgentScopeControl],
  template: `
    <openclaw-agent-scope-control
      [agents]="agents() ?? []"
      [additionalAgentIds]="store.reportedAgentIds()"
      [selection]="selection"
      [selectedId]="scopeId()"
    />
  `,
  styles: `
    :host {
      display: inline-flex;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageAgentScope {
  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly store = inject(UsagePageStore);
  protected readonly selection = this.context.agentSelection;
  protected readonly agents = storeSignal(
    this.context.agents,
    () => this.context.agents.state.agentsList?.agents,
    { equal: Object.is },
  );
  protected readonly scopeId = storeSignal(this.selection, () => this.selection.state.scopeId, {
    equal: Object.is,
  });
}
