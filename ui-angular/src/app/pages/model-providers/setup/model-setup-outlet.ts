import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  inputBinding,
  output,
  outputBinding,
  type Type,
  untracked,
  viewChild,
  ViewContainerRef,
} from "@angular/core";
import type { FirstRunState } from "../state/model-providers-page-state";
import { MODEL_SETUP_PANEL } from "./model-setup-mount";

/** Draws the setup screen once its code is there. */
@Component({
  selector: "app-model-setup-outlet",
  template: `<ng-container #slot />`,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSetupOutlet {
  readonly firstRun = input.required<boolean>();
  readonly agentLabel = input.required<string>();
  readonly credentialChoices = input.required<readonly string[]>();
  readonly discoveryOpen = input(false);
  readonly resultsBelow = input(false);
  readonly closed = output();
  readonly firstRunState = output<FirstRunState>();
  /** The screen is on the page. */
  readonly shown = output();

  private readonly slot = viewChild.required("slot", { read: ViewContainerRef });

  constructor() {
    const { component } = inject(MODEL_SETUP_PANEL);
    afterRenderEffect(() => {
      const type = component();
      const slot = this.slot();
      if (type) untracked(() => this.draw(slot, type));
    });
  }

  private draw(slot: ViewContainerRef, type: Type<unknown>): void {
    slot.clear();
    slot.createComponent(type, {
      bindings: [
        inputBinding("firstRun", this.firstRun),
        inputBinding("agentLabel", this.agentLabel),
        inputBinding("credentialChoices", this.credentialChoices),
        inputBinding("discoveryOpen", this.discoveryOpen),
        inputBinding("resultsBelow", this.resultsBelow),
        outputBinding("closed", () => this.closed.emit()),
        outputBinding<FirstRunState>("firstRunState", (state) => this.firstRunState.emit(state)),
      ],
    });
    this.shown.emit();
  }
}
