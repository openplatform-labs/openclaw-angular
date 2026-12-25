import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { ProviderIcon } from "../../../shared/model/provider-icon";

/** A provider in the list, or with `card` a way to sign in to it. */
@Component({
  selector: "button[appLoginOption]",
  imports: [ProviderIcon],
  template: `
    @if (provider(); as provider) {
      <app-provider-icon [provider]="provider" [size]="26" />
    }
    <span class="copy">
      <strong>{{ label() }}</strong>
      @if (hint(); as hint) {
        <span>{{ hint }}</span>
      }
    </span>
  `,
  host: { type: "button", "[class.card]": "!provider()" },
  styles: `
    :host {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      box-sizing: border-box;
      width: 100%;
      min-height: 44px;
      padding: 6px var(--space-2);
      border: 0;
      border-radius: var(--menu-item-radius);
      background: transparent;
      color: var(--text);
      font-size: var(--control-ui-text-md);
      text-align: start;

      &:hover:not(:disabled) {
        background: var(--cds-background-hover);
      }

      &:focus-visible {
        outline: 2px solid var(--ring);
        outline-offset: -2px;
      }

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    }

    :host(.card) {
      min-height: 52px;
      padding: var(--space-3);
      border: 1px solid var(--cds-border-subtle);
      border-radius: var(--radius-md);
    }

    .copy {
      display: grid;
      gap: var(--space-1);
      min-width: 0;
      overflow-wrap: anywhere;

      > span {
        color: var(--muted);
        font-size: var(--control-ui-text-xs);
      }
    }

    strong {
      font-weight: 500;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginOption {
  readonly label = input.required<string>();
  readonly hint = input<string>();
  /** Shows the icon of the provider, as a row of a list. */
  readonly provider = input<string>();
}
