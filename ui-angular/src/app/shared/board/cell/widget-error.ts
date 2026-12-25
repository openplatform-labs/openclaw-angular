import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../carbon/carbon-element";
import { Button } from "../../ui/button";

registerEnglishCatalog(registerBoardEnglish);

/**
 * A widget that cannot be shown or, with `action`, a change of a widget that failed.
 * Source: BoardWidgetError in ui/src/components/board/board-widget-error.tsx.
 */
@Component({
  selector: "app-board-widget-error",
  imports: [Button, TranslatePipe],
  template: `
    <div
      class="board-widget__error"
      role="alert"
      [class.board-widget__error--inline]="action() && inline()"
      [attr.data-test-id]="action() ? 'board-widget-action-error' : 'board-widget-error'"
    >
      <strong>{{
        (action() ? "board.widget.actionErrorTitle" : "board.widget.errorTitle") | t
      }}</strong>
      <span>{{
        (action() ? "board.widget.actionErrorDetail" : "board.widget.errorDetail") | t
      }}</span>
      <details>
        <summary>{{ "board.widget.errorShow" | t }}</summary>
        <code>{{ detail() }}</code>
      </details>
      @if (retryable()) {
        <button appButton type="button" kind="tertiary" size="sm" (click)="retry.emit()">
          {{ "board.widget.retry" | t }}
        </button>
      }
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardWidgetError {
  readonly error = input.required<unknown>();
  readonly action = input(false, { transform: flag });
  /** Stands below something else instead of filling the widget. */
  readonly inline = input(false, { transform: flag });
  /** Shows the button that emits `retry`. */
  readonly retryable = input(false, { transform: flag });
  readonly retry = output();

  protected readonly detail = computed(() =>
    this.action() ? String(this.error()) : formatUiError(this.error()),
  );
}
