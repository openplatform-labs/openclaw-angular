import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { PeopleError } from "@ui/pages/access/people-error.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { InlineAlert } from "../../../shared/ui/inline-alert";

/** What went wrong and what to do about it, with the redacted technical text. */
@Component({
  selector: "app-access-error",
  imports: [InlineAlert],
  template: `
    @for (failure of failures(); track failure) {
      <app-inline-alert class="ocid-access__error" tone="danger" [compact]="!page()">
        {{ failure.message }}
        @if (failure.diagnostic) {
          <details class="ocid-access__details">
            <summary>Technical details</summary>
            <code>{{ failure.diagnostic }}</code>
          </details>
        }
      </app-inline-alert>
    }
  `,
  styleUrl: "../styles/details.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OperationErrorView {
  readonly error = input<PeopleError | null | undefined>();
  readonly page = input(false, { transform: flag });
  /** At most one. A list, so that another error is announced and starts closed. */
  protected readonly failures = computed(() => {
    const error = this.error();
    return error ? [error] : [];
  });
}
