import { afterNextRender, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { finishBootFrame } from "@ui/app/boot-composer.ts";
import { Button } from "../../shared/ui/button";

/** A document without a shell that has nothing to show but one sentence, and a way out of it. */
@Component({
  selector: "app-document-message",
  imports: [Button],
  template: `
    <p [attr.role]="role()" [class.failed]="failed()">{{ message() }}</p>
    @if (actionLabel(); as label) {
      <button appButton type="button" kind="ghost" size="md" (click)="action.emit()">
        {{ label }}
      </button>
    }
  `,
  // .connect-splash in ui/src/styles/components.css.
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      align-items: center;
      justify-content: center;
      min-height: 100%;
      padding: 24px;
      background: var(--bg);
      text-align: center;
    }

    p {
      max-width: 60ch;
      margin: 0;
      color: var(--muted);
      font-size: var(--control-ui-text-md);
      line-height: 1.5;
      overflow-wrap: anywhere;

      &.failed {
        color: var(--danger);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocumentMessage {
  readonly message = input.required<string>();
  /** Without it there is no button. */
  readonly actionLabel = input<string | null>(null);
  readonly role = input<"alert" | "status">("alert");
  /** Something went wrong, so the sentence has the colour of an error. */
  readonly failed = input(false);
  readonly action = output();

  constructor() {
    afterNextRender(() => finishBootFrame());
  }
}
