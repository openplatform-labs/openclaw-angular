import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import type { ModelProvidersView } from "../state/default-models";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { MODEL_SETUP_PANEL } from "./model-setup-mount";
import { ModelSetupOutlet } from "./model-setup-outlet";

/** What the gateway found by itself, for the person who sets it up. */
@Component({
  selector: "app-first-run-setup",
  imports: [LazyViewError, ModelSetupOutlet],
  template: `
    @if (panel.component()) {
      <app-model-setup-outlet
        [firstRun]="true"
        [agentLabel]="view().discovery.agentLabel"
        [credentialChoices]="view().discovery.credentialChoices"
        [discoveryOpen]="setup().discoveryOpen()"
        [resultsBelow]="setup().resultsBelow()"
        (firstRunState)="setup().report($event)"
        (closed)="setup().close()"
      />
    } @else if (panel.failure(); as failure) {
      <app-lazy-view-error [error]="failure.error" (retry)="panel.load()" />
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FirstRunSetup {
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();

  protected readonly panel = inject(MODEL_SETUP_PANEL);
  protected readonly setup = computed(() => this.page().setup);

  constructor() {
    this.panel.load();
  }
}
