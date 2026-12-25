import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { Spinner } from "../../../../shared/ui/spinner";

/**
 * A code to compare or to type on another screen, large and in the middle:
 *
 *     <app-openclaw-id-code [code]="code()" />
 *
 * Without a code it shows that one is on its way, at the same height, with the content as the text
 * for what it waits for. It announces a new code.
 */
@Component({
  selector: "app-openclaw-id-code",
  imports: [Spinner],
  template: `
    @if (code(); as code) {
      <span class="mono">{{ code }}</span>
    } @else {
      <app-spinner [size]="16" />
      <span class="waiting"><ng-content /></span>
    }
  `,
  host: { "aria-live": "polite" },
  // `.openclaw-id-approval__number` in ui/src/components/openclaw-id/owner-devices-dialog.css.
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: center;
      min-width: 0;
      min-height: 72px;
      padding-inline: var(--space-2);
      border-radius: 14px;
      background: color-mix(in srgb, var(--text) 5%, var(--bg-content));
      color: var(--text-strong);
      font: 600 calc(30px * var(--control-ui-text-scale, 1)) / 1.2 var(--mono);
      letter-spacing: 0.14em;
      overflow-wrap: anywhere;
      text-align: center;
      user-select: text;
    }

    .mono {
      margin-inline-end: -0.14em;
      word-spacing: -0.28em;
    }

    .waiting {
      color: var(--muted);
      font: 400 calc(13px * var(--control-ui-text-scale, 1)) / 1.4 var(--font-body);
      letter-spacing: 0;
      text-align: start;

      &:not(:empty) {
        margin-inline-start: 10px;
      }
    }

    app-spinner {
      color: var(--muted);
    }

    @media (max-width: 480px) {
      :host {
        font-size: calc(24px * var(--control-ui-text-scale, 1));
      }
    }

    @media (forced-colors: active) {
      :host {
        border: 1px solid CanvasText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenClawIdCode {
  readonly code = input.required<string | null | undefined>();
}
