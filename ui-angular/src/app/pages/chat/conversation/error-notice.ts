import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ToastOptions } from "@ui/lib/toast.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { ToastNotice } from "../../../shared/dialogs/toast-notice";
import { CopyButton } from "../../../shared/ui/copy-button";
import { ErrorDetails } from "../../../shared/ui/error-details";
import type { ErrorNotice } from "../view/notice-content";

/**
 * An error that stays until it is dismissed or solved, with its details and what can be done.
 * `card`: it stands among the cards above the composer instead of over the conversation.
 */
@Component({
  selector: "app-chat-error-notice",
  imports: [CopyButton, ErrorDetails, ToastNotice],
  template: `
    @let shown = notice();
    <openclaw-toast-notice
      class="chat-error"
      [class.chat-composer-neighbor-card]="card()"
      [class.chat-composer-neighbor-card--danger]="card()"
      [options]="options()"
      [dismissible]="!!shown.onDismiss"
      [dismissLabel]="shown.dismissLabel"
      (dismiss)="shown.onDismiss?.()"
    >
      @if (shown.actions.length > 0) {
        <div toastAction class="stack chat-error__actions">
          @for (action of shown.actions; track action.label) {
            <button
              type="button"
              class="app-toast__action"
              [class.app-toast__action--primary]="action.primary"
              [class.chat-error__discard]="action.primary"
              [attr.title]="action.title"
              (click)="action.run()"
            >
              {{ action.label }}
            </button>
          }
        </div>
      }
      @if (shown.detail !== undefined) {
        <app-error-details
          class="lazy-view-error__details"
          [error]="shown.detail"
          [label]="shown.detailLabel"
        >
          <app-copy-button detailsAction bare [text]="shown.copyText" [label]="shown.copyLabel" />
        </app-error-details>
      }
    </openclaw-toast-notice>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatErrorNotice {
  readonly notice = input.required<ErrorNotice>();
  readonly card = input(false, { transform: flag });

  protected readonly options = computed((): ToastOptions => {
    const { title: message, description } = this.notice();
    return { message, description, severity: "error" };
  });
}
