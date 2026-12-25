import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isArchiveAccessDeniedError } from "@ui/lib/gateway-errors.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** Why the list or the meeting could not be read, with a way to try again. */
@Component({
  selector: "app-meetings-read-error",
  imports: [Button, InlineAlert, TranslatePipe],
  template: `
    <app-inline-alert
      class="transcripts-notice"
      data-read-error
      tabindex="-1"
      tone="danger"
      [heading]="(forbidden() ? 'transcripts.forbidden' : 'transcripts.loadError') | t"
    >
      {{ forbidden() ? ("transcripts.forbiddenHint" | t) : reason() }}
      <button
        appButton
        data-alert-action
        type="button"
        kind="tertiary"
        [busy]="busy()"
        (click)="retry.emit()"
      >
        {{ "common.retry" | t }}
      </button>
    </app-inline-alert>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsReadError {
  readonly error = input.required<unknown>();
  readonly busy = input(false, { transform: flag });
  readonly retry = output();
  protected readonly forbidden = computed(() => isArchiveAccessDeniedError(this.error()));
  protected readonly reason = computed(() => formatUiError(this.error()));
}
