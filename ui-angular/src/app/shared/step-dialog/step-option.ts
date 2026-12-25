import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { WizardStepOption } from "./step-context";

/** The name of an option and what it means. */
@Component({
  selector: "app-step-option",
  template: `
    <strong>{{ option().label }}</strong>
    @if (option().hint) {
      <small>{{ option().hint }}</small>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      overflow-wrap: anywhere;
      text-align: start;
    }

    strong,
    small {
      display: block;
    }

    strong {
      font-weight: var(--step-option-weight, 600);
    }

    small {
      margin-top: 2px;
      color: var(--step-option-hint, var(--muted));
      font-size: var(--control-ui-text-sm);
      font-weight: 400;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepOption {
  readonly option = input.required<WizardStepOption>();
}
