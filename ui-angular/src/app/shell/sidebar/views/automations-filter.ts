import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { SectionFilter } from "../sessions/section-filter";
import { automationFilterOptions } from "./automation-filter-options";

/** The filter of the automations for the Automations page. The sidebar has it in its heading. */
@Component({
  selector: "app-automations-filter",
  imports: [SectionFilter],
  template: `<app-section-filter [options]="options()" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationsFilter {
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly agents = storeSignal(this.context.agents, () => this.context.agents.state);

  protected readonly options = computed(() => {
    this.agents();
    return automationFilterOptions(this.context);
  });
}
