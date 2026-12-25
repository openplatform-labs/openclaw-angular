import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/** The picture of a switch, for a menu row that has the role and the state itself. */
@Component({
  selector: "app-switch-indicator",
  template: `
    @if (checked()) {
      <svg viewBox="0 0 6 5"><path d="M2.2 2.7L5 0 6 1 2.2 5 0 2.7 1 1.5z" /></svg>
    }
  `,
  host: { "aria-hidden": "true", "[class.on]": "checked()" },
  styles: `
    :host {
      position: relative;
      display: inline-flex;
      flex: none;
      align-items: center;
      inline-size: 2rem;
      block-size: 1rem;
      padding-inline: 0.1875rem;
      border-radius: var(--radius-full);
      background: var(--cds-toggle-off);
      transition: background var(--duration-fast) var(--ease-out);
    }

    :host::before {
      inline-size: 0.625rem;
      block-size: 0.625rem;
      border-radius: 50%;
      background: var(--cds-icon-on-color);
      content: "";
      transition: translate var(--duration-fast) var(--ease-out);
    }

    :host(.on) {
      background: var(--cds-support-success);
    }

    :host(.on)::before {
      translate: 1rem;
    }

    :host(.on:dir(rtl))::before {
      translate: -1rem;
    }

    /* As in Carbon, so that the state does not depend on the colour alone. */
    svg {
      position: absolute;
      inset-block-start: 0.375rem;
      inset-inline-end: 0.3125rem;
      inline-size: 0.375rem;
      block-size: 0.3125rem;
      fill: var(--cds-support-success);
    }

    @media (prefers-reduced-motion: reduce) {
      :host,
      :host::before {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host {
        background: ButtonFace;
        outline: 1px solid ButtonText;
      }

      :host::before {
        background: ButtonText;
        forced-color-adjust: none;
      }

      :host(.on) {
        background: Highlight;
        forced-color-adjust: none;
      }

      :host(.on)::before {
        background: HighlightText;
      }

      svg {
        fill: Highlight;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SwitchIndicator {
  readonly checked = input.required<boolean>();
}
