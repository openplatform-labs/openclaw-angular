import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";

/** The picture of a radio button, for a row that has the role and the state itself. */
@Component({
  selector: "app-radio-mark",
  template: "",
  host: {
    "aria-hidden": "true",
    "[class.checked]": "checked()",
    "[class.disabled]": "disabled()",
  },
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 18px;
      height: 18px;
      border: 1px solid var(--cds-icon-primary);
      border-radius: 50%;
    }

    :host::after {
      width: 8px;
      height: 8px;
      border-radius: inherit;
      background: var(--cds-icon-primary);
      content: "";
      scale: 0;
      transition: scale var(--duration-fast) var(--ease-out);
    }

    :host(.checked)::after {
      scale: 1;
    }

    :host(.disabled) {
      border-color: var(--cds-icon-disabled);
    }

    :host(.disabled)::after {
      background: var(--cds-icon-disabled);
    }

    @media (prefers-reduced-motion: reduce) {
      :host::after {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host::after {
        background: ButtonText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RadioMark {
  readonly checked = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
}
