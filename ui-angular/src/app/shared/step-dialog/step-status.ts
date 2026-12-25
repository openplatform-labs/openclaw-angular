import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { Spinner } from "../ui/spinner";
import { StepContext } from "./step-context";

/** The error of an answer, or that the gateway is working on it, in room that is kept for them. */
@Component({
  selector: "app-step-status",
  imports: [Spinner],
  template: `
    <div role="status">
      @if (!context.error() && context.busy() && context.busyText(); as text) {
        <app-spinner [size]="14" />{{ text }}
      }
    </div>
    @if (context.error(); as error) {
      <div class="error" role="alert" [id]="context.errorId()">
        <span>{{ error }}</span>
      </div>
    }
  `,
  host: { "[class.reserved]": "context.reservesStatus()" },
  styles: `
    :host {
      display: block;
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
      line-height: 1.4;
    }

    :host(.reserved) {
      min-height: 2lh;
    }

    /* Without room of its own, an empty status must not leave a gap either. */
    :host(:not(.reserved)) {
      display: contents;
    }

    div:empty {
      position: absolute;
    }

    div:not(:empty) {
      display: flex;
      gap: var(--space-2);
      align-items: baseline;
    }

    span {
      min-width: 0;
      overflow-wrap: anywhere;
      white-space: pre-line;
    }

    app-spinner {
      align-self: center;
    }

    /* As the errors that Carbon's fields show themselves. */
    .error {
      color: var(--cds-text-error);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepStatus {
  protected readonly context = inject(StepContext);
}
