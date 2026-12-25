import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import { formatUiError, formatUiErrorDetails, UserFacingError } from "@ui/lib/format-error.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";

/**
 * The technical text of an error, without tokens and other secrets, behind "Show details". Closed
 * again for every new text. Draws nothing without an error. `[detailsAction]` goes beside the text.
 */
@Component({
  selector: "app-error-details",
  imports: [IconDirective, TranslatePipe],
  template: `
    @for (message of messages(); track message.text) {
      <details>
        <summary>
          {{ "common.showDetails" | t }}
          <svg [appIcon]="chevron"></svg>
        </summary>
        <div class="well">
          <code tabindex="0" [attr.aria-label]="label()" [attr.role]="label() ? 'group' : null">{{
            message.text
          }}</code>
          <ng-content select="[detailsAction]" />
        </div>
      </details>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
      max-width: 100%;
    }

    summary {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      min-height: 32px;
      padding: 4px 12px;
      border-radius: var(--radius-full);
      background: transparent;
      color: var(--link);
      font-size: var(--control-ui-text-md);
      list-style: none;

      &::-webkit-details-marker {
        display: none;
      }

      &:hover {
        background: var(--cds-background-hover);
      }

      &:active {
        background: var(--cds-background-active);
      }

      &:focus-visible {
        outline-offset: 0;
      }
    }

    svg {
      flex: none;
      transition: rotate 150ms var(--ease-out);
    }

    details[open] svg {
      rotate: 180deg;
    }

    .well {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      margin-block-start: 8px;
      padding: 12px;
      border-radius: var(--radius-md);
      background: var(--cds-layer-01);
      text-align: start;
    }

    code {
      flex: 1;
      min-width: 0;
      max-height: min(16rem, 35dvh);
      overflow: auto;
      overflow-wrap: anywhere;
      overscroll-behavior: contain;
      color: var(--text);
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
      line-height: 1.65;
      white-space: pre-wrap;
      user-select: text;
    }

    @media (prefers-reduced-motion: reduce) {
      svg {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      .well {
        border: 1px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorDetails {
  readonly error = input.required<unknown>();
  /** Names the text when a page shows several of them. */
  readonly label = input<string>();
  protected readonly chevron = chevronDown;
  /** At most one. A list, so that another text makes a new, closed element. */
  protected readonly messages = computed(() => {
    const error = this.error();
    const message = error == null ? "" : formatUiErrorDetails(error);
    return message ? [{ text: message }] : [];
  });
}

/**
 * What a user may read of a message of the configuration, or "" without one:
 *
 *     protected readonly error = computed(() => configErrorText(this.config().lastError));
 */
export function configErrorText(message: string | null | undefined): string {
  return message ? formatUiError(new UserFacingError(message)) : "";
}
