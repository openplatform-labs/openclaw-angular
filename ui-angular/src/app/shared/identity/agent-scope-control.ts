import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import type { GatewayAgentRow } from "@ui/api/types.ts";
import type { AgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { agentScopeChoice, selectAgentScope } from "./agent-options";
import { AgentSelect } from "./agent-select";

/**
 * Limits a page to one agent, or shows all. It writes the choice to `selection`, the application's
 * `agentSelection`, and is not there while the gateway has a single agent.
 */
@Component({
  selector: "openclaw-agent-scope-control",
  imports: [AgentSelect, TranslatePipe],
  template: `
    @if (choice(); as choice) {
      <openclaw-agent-select
        [options]="choice.options"
        [value]="choice.selected"
        [label]="'agentScope.label' | t"
        [menuLabel]="'agentScope.label' | t"
        (valueChange)="choose(choice.allowAll, $event)"
      />
    }
  `,
  // From .agent-scope-control in ui/src/styles/components.css.
  styles: `
    :host {
      display: inline-flex;
      min-width: 0;
      font-size: 12px;
      font-weight: 600;
    }

    :host:empty {
      display: none;
    }

    openclaw-agent-select {
      --field-font-size: 12px;
      --picker-touch-font-size: 12px;

      min-width: 150px;
      max-width: min(240px, 40vw);
    }

    @media (max-width: 640px) {
      openclaw-agent-select {
        min-width: 128px;
        max-width: 44vw;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentScopeControl {
  readonly agents = input.required<readonly GatewayAgentRow[]>();
  readonly selection = input.required<AgentSelectionCapability>();
  readonly additionalAgentIds = input<readonly string[]>([]);
  readonly allowAll = input(true, { transform: booleanAttribute });
  readonly selectedId = input<string | null>();

  protected readonly choice = computed(() =>
    agentScopeChoice({
      agents: this.agents(),
      selection: this.selection(),
      additionalAgentIds: this.additionalAgentIds(),
      allowAll: this.allowAll(),
      selectedId: this.selectedId(),
    }),
  );

  protected choose(allowAll: boolean, value: string): void {
    selectAgentScope({ selection: this.selection() }, allowAll, value);
  }
}
