import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type OnInit,
  type Type,
} from "@angular/core";
import { LazyPart } from "../../../shell/outlet/lazy-part";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import type { AgentsPageView } from "../state/agents-page-state";
import type { AgentPanel, AgentsPageAgent } from "./agent-panel";
import { LAZY_AGENT_PANELS, type LazyAgentPanel } from "./panels";

const arrived = new Map<LazyAgentPanel, Type<AgentPanel>>();

async function loadPanel(panel: LazyAgentPanel): Promise<Type<AgentPanel>> {
  const load = LAZY_AGENT_PANELS[panel];
  if (!load) {
    throw new Error(`The agent panel "${panel}" is missing in this build.`);
  }
  const component = await load();
  arrived.set(panel, component);
  return component;
}

/** Loads the code of one panel and draws it. Create a new one for another panel. */
@Component({
  selector: "app-agent-panel-outlet",
  imports: [LazyViewError, NgComponentOutlet, SettingsSkeleton],
  template: `
    @if (component(); as component) {
      <ng-container [ngComponentOutlet]="component" [ngComponentOutletInputs]="inputs()" />
    } @else {
      @let state = part.state();
      @if (state.status === "error") {
        <app-lazy-view-error
          inline
          [error]="state.error"
          [stale]="state.stale"
          [busy]="state.retrying"
          (retry)="part.retry()"
        />
      } @else {
        <app-settings-skeleton />
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentPanelOutlet implements OnInit {
  readonly panel = input.required<LazyAgentPanel>();
  readonly page = input.required<AgentsPageView>();
  readonly agent = input.required<AgentsPageAgent>();

  protected readonly part = new LazyPart({ load: () => loadPanel(this.panel()) });
  protected readonly component = computed(() => {
    const state = this.part.state();
    return state.status === "ready" ? state.value : arrived.get(this.panel());
  });
  protected readonly inputs = computed(() => ({ page: this.page(), agent: this.agent() }));

  ngOnInit(): void {
    if (!this.component()) {
      this.part.open();
    }
  }
}
