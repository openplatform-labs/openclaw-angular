import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { flag } from "../../shared/carbon/carbon-element";
import { createModelSetup, type FirstRunSetupState } from "./state/model-setup-owner";
import { ModelSetupView } from "./view/model-setup-view";

/**
 * Finds the models that can be used, signs in to providers and prepares local models. The page of
 * the model providers shows it twice:
 *
 *     <app-model-setup-panel [agentLabel]="agent()" (closed)="close()" />
 *     <app-model-setup-panel firstRun [discoveryOpen]="open()" (firstRunState)="setup.set($event)" />
 *
 * Without `firstRun` it is the open dialog for one agent. With it, it is the setup of a new
 * installation: what was found stands in the page, and `discoveryOpen` opens the dialog.
 */
@Component({
  selector: "app-model-setup-panel",
  imports: [ModelSetupView],
  template: `<app-model-setup-view [view]="view()" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSetupPanel {
  readonly firstRun = input(false, { transform: flag });
  readonly discoveryOpen = input(false, { transform: flag });
  readonly agentLabel = input("");
  /** Sign-ins and providers that the page around it offers itself. */
  readonly credentialChoices = input<readonly string[]>([]);
  /** Puts what was found below the content that follows, in a flex or grid column. */
  readonly resultsBelow = input(false, { transform: flag });
  readonly closed = output();
  readonly firstRunState = output<FirstRunSetupState>();

  protected readonly view = computed(
    createModelSetup(
      {
        element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
        firstRun: this.firstRun,
        discoveryOpen: this.discoveryOpen,
        agentLabel: this.agentLabel,
        credentialChoices: this.credentialChoices,
        resultsBelow: this.resultsBelow,
        close: () => this.closed.emit(),
        report: (state) => this.firstRunState.emit(state),
      },
      inject(APPLICATION_CONTEXT),
    ).view,
  );
}
