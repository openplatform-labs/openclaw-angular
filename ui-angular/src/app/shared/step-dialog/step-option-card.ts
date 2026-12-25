import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark/16.js";
import { flag } from "../carbon/carbon-element";
import { IconDirective } from "../carbon/icon.directive";
import type { WizardStepOption } from "./step-context";
import { StepOption } from "./step-option";

/** An option as a button of its own. The owner sets `aria-checked` or `aria-pressed`. */
@Component({
  selector: "button[appStepOptionCard]",
  imports: [IconDirective, StepOption],
  template: `
    <app-step-option [option]="option()" />
    @if (chosen()) {
      <svg [appIcon]="checkmark"></svg>
    }
  `,
  host: { type: "button", "[class.chosen]": "chosen()" },
  styles: `
    /* The frame of the options with a checkbox, and the chosen look of a tile of Carbon. */
    :host {
      position: relative;
      display: block;
      width: 100%;
      padding: var(--space-2) calc(var(--space-3) + 24px) var(--space-2) var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: transparent;
      color: var(--text-strong);
      font: inherit;
      text-align: start;
      transition:
        border-color var(--duration-fast) var(--ease-out),
        background var(--duration-fast) var(--ease-out);

      &:hover:where(:not(:disabled)) {
        border-color: var(--border-hover);
        background: var(--bg-hover);
      }

      &.chosen {
        border-color: var(--cds-border-inverse);
        background: var(--cds-layer-selected);
      }

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    svg {
      position: absolute;
      inset-block-start: var(--space-2);
      inset-inline-end: var(--space-3);
      width: 16px;
      height: 16px;
      color: var(--accent);
    }

    @media (prefers-reduced-motion: reduce) {
      :host {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host {
        border-color: ButtonBorder;
      }

      :host(.chosen) {
        border-color: Highlight;
      }

      svg {
        color: Highlight;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepOptionCard {
  readonly option = input.required<WizardStepOption>();
  readonly chosen = input(false, { transform: flag });
  protected readonly checkmark = checkmark;
}
