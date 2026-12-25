import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SystemsStore } from "../state/systems.store";

/** Stands wherever charts draw stored readings, so that a failed read is never silent. */
@Component({
  selector: "app-systems-history-error",
  imports: [CdsButton, InlineAlert, TranslatePipe],
  template: `
    @if (store.historyError(); as error) {
      <app-inline-alert class="systems-history-error" tone="danger" role="alert">
        {{ "systems.historyError" | t: { error } }}
        <cds-button data-alert-action size="sm" kind="tertiary" (click)="store.retryHistory()">
          <span aria-hidden="true">{{ "systems.retry" | t }}</span>
          <span class="sr-only">{{ "systems.retryHistory" | t }}</span>
        </cds-button>
      </app-inline-alert>
    }
  `,
  styles: `
    .systems-history-error {
      margin-block: 8px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsHistoryError {
  protected readonly store = inject(SystemsStore);
}
