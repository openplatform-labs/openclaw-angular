import { ChangeDetectionStrategy, Component, computed, input, output, signal } from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import type { CronJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { isCronJobRunning, type resolveCronJobAttention } from "@ui/lib/cron-status.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { createMsFormatter } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";

registerEnglishCatalog(registerCronEnglish);

/** An automation that needs somebody to look at it. */
export type CronAttentionFacts = {
  readonly job: CronJob;
  readonly kind: NonNullable<ReturnType<typeof resolveCronJobAttention>>;
  /** The failed run, when the history has it. */
  readonly runId: string | null;
};

let instances = 0;

/** What went wrong in the last run, what happens next, and why. */
@Component({
  selector: "app-cron-attention",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div class="line">
      <span class="dot" aria-hidden="true"></span>
      <span class="copy"
        ><strong>{{ title() }}</strong
        ><span class="outcome">{{ " · " + outcome() + " " }}</span>
        @if (facts().runId; as runId) {
          <button
            type="button"
            class="review"
            data-test-id="cron-review-failed-run"
            (click)="reviewRun.emit(runId)"
          >
            {{ "cron.attention.reviewRun" | t }}
          </button>
        }
      </span>
      @if (failed()) {
        <button
          type="button"
          class="toggle"
          data-test-id="cron-failure-details-toggle"
          [attr.aria-expanded]="open()"
          [attr.aria-controls]="open() ? causeId : null"
          (click)="open.set(!open())"
        >
          {{ "cron.attention.errorDetails" | t }}<svg [appIcon]="chevronDown"></svg>
        </button>
      }
    </div>
    @if (!failed()) {
      <div class="outcome">{{ summary() }}</div>
    } @else if (open()) {
      <pre class="cron-error-details__text" tabindex="0" [id]="causeId">{{ cause() }}</pre>
    }
  `,
  host: { class: "cron-failure-details", role: "alert" },
  styleUrl: "./attention.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronAttention {
  readonly facts = input.required<CronAttentionFacts>();
  readonly reviewRun = output<string>();

  protected readonly chevronDown = chevronDown;
  protected readonly causeId = `cron-failure-cause-${(instances += 1)}`;
  protected readonly open = signal(false);
  protected readonly failed = computed(() => this.facts().kind === "error");
  protected readonly title = computed(() => {
    if (this.facts().job.state.autoDisabled) return t("cron.attention.autoDisabledTitle");
    return t(this.failed() ? "cron.attention.title" : `cron.result.${this.facts().kind}`);
  });
  protected readonly outcome = computed(() => {
    const job = this.facts().job;
    if (job.state.autoDisabled) return t("cron.attention.effectsUnknown");
    if (isCronJobRunning(job)) return t("cron.attention.running");
    const next = job.state.nextRunAtMs;
    return typeof next === "number"
      ? t("cron.attention.nextRun", {
          time: createMsFormatter(undefined, t("common.na"))(next),
        })
      : t("cron.attention.noNextRun");
  });
  protected readonly summary = computed(() =>
    formatUiExternalText(this.facts().job.state.lastMeaningfulResult?.summary),
  );
  protected readonly cause = computed(() => {
    const { lastDiagnosticSummary, lastError } = this.facts().job.state;
    const error = formatUiExternalText(lastError, t("cron.attention.causeUnknown"));
    const diagnostic = formatUiExternalText(lastDiagnosticSummary);
    return diagnostic && diagnostic !== error ? `${error} — ${diagnostic}` : error;
  });
}
