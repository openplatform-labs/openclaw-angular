import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Spinner } from "../../../shared/ui/spinner";
import { DebugReportView } from "./debug-report-view";
import type { UpdateOutput } from "./update-history";
import type { UpdateStepView } from "./update-steps";

/** The steps of an update: `<ol appUpdateSteps [steps]="run.steps"></ol>`. */
@Component({
  selector: "ol[appUpdateSteps]",
  imports: [Spinner],
  template: `
    @for (step of steps(); track step.step) {
      <li
        class="updates-steps__step"
        [attr.data-step]="step.step"
        [attr.data-status]="step.status"
        [attr.aria-current]="step.status === 'current' ? 'step' : null"
      >
        <span class="updates-steps__bar" aria-hidden="true"></span>
        <span class="updates-steps__title">
          @if (step.status === "current") {
            <app-spinner />
          }
          {{ step.title }}
        </span>
        <span
          class="updates-steps__detail"
          [attr.role]="step.timer ? 'timer' : null"
          [attr.aria-live]="step.timer ? 'off' : null"
          >{{ step.detail }}</span
        >
      </li>
    }
  `,
  host: { class: "updates-steps" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateSteps {
  readonly steps = input.required<readonly UpdateStepView[]>();
}

/** What the updater wrote. */
@Component({
  selector: "app-update-output",
  template: `
    <details class="updates-output">
      <summary>{{ output().label }}</summary>
      <pre class="code-block" tabindex="0">{{ output().text }}</pre>
    </details>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateOutputView {
  readonly output = input.required<UpdateOutput>();
}

/** Steps, output and report of an update that is over, behind "Show details". */
@Component({
  selector: "app-update-details",
  imports: [DebugReportView, TranslatePipe, UpdateOutputView, UpdateSteps],
  template: `
    <details class="updates-disclosure">
      <summary>{{ "updates.history.showDetails" | t }}</summary>
      <div class="updates-disclosure__body">
        @if (steps(); as steps) {
          <ol appUpdateSteps [steps]="steps" [attr.aria-label]="'updates.history.steps' | t"></ol>
        } @else {
          <p class="muted">{{ "updates.history.unstaged" | t }}</p>
        }
        @if (output(); as output) {
          <app-update-output [output]="output" />
        }
        @if (client(); as client) {
          <app-debug-report [client]="client" [runId]="runId()" />
        }
        @if (hint(); as hint) {
          <p class="muted">{{ hint }}</p>
        }
      </div>
    </details>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateDetails {
  readonly runId = input.required<string>();
  /** Null: the update did not get as far as a step. */
  readonly steps = input.required<readonly UpdateStepView[] | null>();
  readonly output = input.required<UpdateOutput | null>();
  /** Null: this operator cannot read reports. */
  readonly client = input.required<GatewayBrowserClient | null>();
  readonly hint = input<string | null>(null);
}
