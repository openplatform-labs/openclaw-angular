import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale, t } from "@ui/lib/reactive/i18n.ts";
import {
  activityRunInspectorSelectorHref,
  classifyRunInspection,
  type RunInspectorResult,
} from "@ui/pages/activity/run-inspector-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RunMissingEvidence, RunPagination, RunRemediation } from "./run-evidence";
import { RunRef } from "./run-values";

export type UnavailableIdentity = Exclude<RunInspectorResult["identity"], { state: "present" }>;

/** Why there is no identity for a run, or which of its executions to choose. */
@Component({
  selector: "app-run-unavailable",
  imports: [RunMissingEvidence, RunPagination, RunRef, RunRemediation, TranslatePipe],
  template: `
    <div class="run-inspector__result-state" role="status" [attr.aria-label]="title()">
      <h3>{{ title() }}</h3>
      <p>{{ diagnostic() + ".description" | t }}</p>
      <p>
        {{ "activity.runInspector.diagnosticReason" | t }}
        <app-run-ref [mono]="true" [value]="identity().reasonCode" />
      </p>
    </div>
    @if (candidates(); as candidates) {
      <ol
        class="run-inspector__candidate-list"
        [attr.aria-label]="'activity.runInspector.candidates.listLabel' | t"
      >
        @for (candidate of candidates; track candidate.id) {
          <li>
            <span>{{ candidate.recorded }}</span>
            <a data-app-route [href]="candidate.href">
              {{ "activity.runInspector.candidates.executionReference" | t }}
              <app-run-ref [mono]="true" [value]="candidate.id" />
            </a>
          </li>
        }
      </ol>
      @if (result().nextExecutionCursor) {
        <app-run-pagination
          kind="candidates"
          [status]="pageStatus()"
          [disabled]="disabled()"
          (load)="loadMore.emit()"
        />
      }
    }
    <app-run-missing-evidence [values]="identity().missingEvidence" />
    <app-run-remediation [steps]="identity().remediation" />
  `,
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunUnavailable {
  readonly result = input.required<RunInspectorResult>();
  readonly identity = input.required<UnavailableIdentity>();
  readonly basePath = input.required<string>();
  readonly pageStatus = input<"loading" | "error">();
  readonly disabled = input(false);
  readonly loadMore = output<void>();

  protected readonly diagnostic = computed(() => {
    const kind = classifyRunInspection(this.result());
    return `activity.runInspector.diagnostic.${kind === "not-found" ? "notFound" : kind}`;
  });
  protected readonly title = computed(() => t(`${this.diagnostic()}.title`));
  protected readonly candidates = computed(() => {
    const identity = this.identity();
    return identity.state === "ambiguous"
      ? identity.candidates.map(({ executionId, createdAt }) => ({
          id: executionId,
          href: activityRunInspectorSelectorHref(
            { kind: "execution", id: executionId },
            this.basePath(),
          ),
          recorded: t("activity.runInspector.candidates.recorded", {
            date: new Date(createdAt).toLocaleString(getLocale()),
          }),
        }))
      : undefined;
  });
}
