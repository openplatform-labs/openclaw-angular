import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import { flag } from "../carbon/carbon-element";
import { CdsButton } from "../carbon/elements/button";
import { StepContext } from "./step-context";

/** The button that gives the answer. */
@Component({
  selector: "app-step-answer",
  imports: [CdsButton],
  template: `
    <cds-button
      size="md"
      data-modal-primary-focus
      [disabled]="context.busy() || disabled()"
      (click)="answer.emit()"
      >{{ context.answerLabel() ?? label() }}</cds-button
    >
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepAnswer {
  protected readonly context = inject(StepContext);
  readonly label = input.required<string>();
  readonly disabled = input(false, { transform: flag });
  readonly answer = output();
}
