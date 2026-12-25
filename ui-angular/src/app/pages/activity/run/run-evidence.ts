import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RunRef } from "./run-values";

/** What the record does not say. */
@Component({
  selector: "app-run-missing-evidence",
  imports: [RunRef, TranslatePipe],
  template: `
    <section class="run-inspector__section" [attr.aria-labelledby]="headingId()">
      @if (nested()) {
        <h6 [id]="headingId()">{{ "activity.runInspector.missingEvidenceHeading" | t }}</h6>
      } @else {
        <h3 [id]="headingId()">{{ "activity.runInspector.missingEvidenceHeading" | t }}</h3>
      }
      @if (values().length === 0) {
        <p>{{ "activity.runInspector.noMissingEvidence" | t }}</p>
      } @else {
        <ul class="run-inspector__code-list">
          @for (value of values(); track $index) {
            <li><app-run-ref [mono]="true" [value]="value" /></li>
          }
        </ul>
      }
    </section>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunMissingEvidence {
  readonly values = input.required<readonly string[]>();
  readonly headingId = input("run-inspector-missing-heading");
  /** Inside a receipt, below its headings. */
  readonly nested = input(false);
}

/** What can be done about it. */
@Component({
  selector: "app-run-remediation",
  imports: [RunRef, TranslatePipe],
  template: `
    @if (steps().length > 0) {
      <section class="run-inspector__section" [attr.aria-labelledby]="headingId()">
        @if (nested()) {
          <h6 [id]="headingId()">{{ "activity.runInspector.nextStepsHeading" | t }}</h6>
        } @else {
          <h3 [id]="headingId()">{{ "activity.runInspector.nextStepsHeading" | t }}</h3>
        }
        <ul class="run-inspector__remediation-list">
          @for (step of steps(); track step.code) {
            <li>
              <span>{{ step.text }}</span>{{ " " }}<app-run-ref [mono]="true" [value]="step.code" />
            </li>
          }
        </ul>
      </section>
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunRemediation {
  readonly steps = input.required<readonly { code: string; text: string }[]>();
  readonly headingId = input("run-inspector-remediation-heading");
  readonly nested = input(false);
}

/** Says that there is more, and loads it. */
@Component({
  selector: "app-run-pagination",
  imports: [CdsButton, TranslatePipe],
  template: `
    <div class="run-inspector__pagination">
      <span>{{ key("more") | t }}</span>
      <cds-button
        size="sm"
        kind="tertiary"
        [disabled]="disabled() || status() === 'loading'"
        (click)="load.emit()"
        >{{ key(status() === "loading" ? "loadingMore" : "loadMore") | t }}</cds-button
      >
      @if (status() === "error") {
        <span role="alert">{{ key("loadMoreError") | t }}</span>
      }
    </div>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunPagination {
  readonly kind = input.required<"candidates" | "decisions">();
  readonly status = input<"loading" | "error">();
  readonly disabled = input(false);
  readonly load = output<void>();

  private readonly prefix = computed(() => `activity.runInspector.${this.kind()}`);

  protected key(name: string): string {
    return `${this.prefix()}.${name}`;
  }
}
