import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** What is wrong with the draft. `reset` undoes the cause, where that is possible. */
@Component({
  selector: "app-draft-error",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    <app-inline-alert tone="danger" class="new-session-page__error new-session-page__alert">
      {{ text() }}
      @if (reset(); as reset) {
        <button data-alert-action appButton type="button" kind="tertiary" (click)="reset()">
          {{ "common.reset" | t }}
        </button>
      }
    </app-inline-alert>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftError {
  readonly message = input.required<string>();
  readonly reset = input<() => void>();

  /** Without credentials that an error of the Gateway may quote. */
  protected readonly text = computed(() => formatUiError(this.message()));
}
