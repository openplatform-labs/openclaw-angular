import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { Spinner } from "../../../shared/ui/spinner";
import type { ContextCompact } from "./context-compact";

/**
 * Shortens the conversation on request. Nothing where the session cannot be compacted.
 *
 *     <app-context-compact-button [compact]="usage.compact" />
 *
 * Port of ContextCompactButton in ui/src/pages/chat/components/chat-context-compact.tsx.
 */
@Component({
  selector: "app-context-compact-button",
  imports: [Spinner],
  template: `
    @if (compact().view(); as view) {
      <button
        type="button"
        class="chat-context__compact"
        [class.chat-context__compact--high]="view.warning"
        [disabled]="view.disabled"
        [attr.aria-busy]="view.compacting ? 'true' : null"
        [title]="view.title"
        (click)="run()"
      >
        @if (view.compacting) {
          <app-spinner />
        }
        {{ view.label }}
      </button>
    }
  `,
  styleUrl: "./styles/context-compact.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextCompactButton {
  readonly compact = input.required<ContextCompact>();

  protected run(): void {
    void this.compact().run();
  }
}
