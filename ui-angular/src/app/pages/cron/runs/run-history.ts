import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import branch from "@carbon/icons/es/branch/16.js";
import filterIcon from "@carbon/icons/es/filter/16.js";
import type { CronReviewOffer } from "@openclaw-src/cron/review/review.js";
import type { CronCompactJob, CronJob } from "@ui/api/types.ts";
import {
  createCompactMsFormatter,
  formatCompactTokenCount,
  formatRelativeTimestamp,
} from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsSectionHeader } from "../../../shared/settings-kit/settings-section";
import { ErrorDetails } from "../../../shared/ui/error-details";
import { IconButton } from "../../../shared/ui/icon-button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Spinner } from "../../../shared/ui/spinner";
import type { CronProps } from "../cron-props";
import { CronRunEntry } from "./run-entry";
import { type CronRunFilterProps, CronRunFilters } from "./run-filters";

export type CronConditionActivityFacts = {
  readonly checkCount: number;
  readonly lastCheckedAtMs?: number;
  readonly lastFiredAtMs?: number;
};

export type CronRunningJob = Pick<CronCompactJob, "id" | "name" | "displayName" | "runningAtMs">;

export type CronRunsProps = CronRunFilterProps &
  Pick<
    CronProps,
    | "runs"
    | "runsState"
    | "runsError"
    | "highlightedRunId"
    | "runsHasMore"
    | "runsLoadingMore"
    | "onLoadMoreRuns"
    | "onRetryRuns"
    | "onRunMount"
  > & {
    readonly runsInProgress?: readonly CronRunningJob[];
  };

let instances = 0;

/** How often the condition of an automation was checked, and when it was true. */
@Component({
  selector: "app-cron-condition-activity",
  imports: [IconDirective, TranslatePipe],
  template: `
    <div>
      <div class="title"><svg [appIcon]="branch"></svg>{{ "cron.runs.conditionActivity" | t }}</div>
      <div class="hint">{{ "cron.runs.conditionActivityHint" | t }}</div>
    </div>
    <dl>
      @for (metric of metrics(); track metric.label) {
        <div>
          <dt>{{ metric.label }}</dt>
          <dd>{{ metric.value }}</dd>
        </div>
      }
    </dl>
  `,
  host: { "data-test-id": "cron-condition-activity" },
  styleUrl: "./condition-activity.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronConditionActivity {
  readonly activity = input.required<CronConditionActivityFacts>();

  protected readonly branch = branch;
  protected readonly metrics = computed(() => {
    const { checkCount, lastCheckedAtMs, lastFiredAtMs } = this.activity();
    return [
      { label: t("cron.runs.checks"), value: String(checkCount) },
      {
        label: t("cron.runs.lastChecked"),
        value: formatRelativeTimestamp(lastCheckedAtMs, { fallback: t("cron.runs.notChecked") }),
      },
      {
        label: t("cron.runs.lastFired"),
        value: formatRelativeTimestamp(lastFiredAtMs, { fallback: t("cron.runs.neverFired") }),
      },
    ];
  });
}

/** What was found when the runs of an automation were looked through, with a better way to do it. */
@Component({
  selector: "app-cron-review-offer",
  imports: [CdsButton, InlineAlert, TranslatePipe],
  template: `
    @if (!dismissed()) {
      <app-inline-alert
        tone="success"
        role="none"
        data-test-id="cron-review-offer"
        [heading]="(script() ? 'cron.review.scriptTitle' : 'cron.review.promptTitle') | t"
      >
        {{ offer().reason }}
        @if (savings(); as savings) {
          {{ savings }}
        }
        <details>
          <summary>
            {{ (script() ? "cron.review.showScript" : "cron.review.showPrompt") | t }}
          </summary>
          <pre tabindex="0">{{ text() }}</pre>
        </details>
        <cds-button data-alert-action kind="ghost" size="sm" (click)="dismissed.set(true)">{{
          "cron.review.notNow" | t
        }}</cds-button>
        <cds-button
          data-alert-action
          size="sm"
          [disabled]="busy()"
          (click)="busy() || apply.emit()"
          >{{ (script() ? "cron.review.switch" : "cron.review.usePrompt") | t }}</cds-button
        >
      </app-inline-alert>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    details {
      margin-top: var(--space-2);
    }

    pre {
      max-height: 320px;
      margin: var(--space-2) 0 0;
      padding: var(--space-2) var(--space-3);
      overflow: auto;
      border-radius: var(--radius-md);
      background: color-mix(in srgb, var(--text) 5%, transparent);
      font-family: var(--mono);
      font-size: var(--control-ui-text-sm);
      white-space: pre-wrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronReviewOfferAlert {
  readonly offer = input.required<CronReviewOffer>();
  readonly busy = input(false, { transform: flag });
  readonly apply = output();

  protected readonly script = computed(() => this.offer().kind === "script");
  protected readonly text = computed(() => {
    const offer = this.offer();
    return offer.kind === "script" ? offer.script : offer.message;
  });
  protected readonly dismissed = linkedSignal({ source: this.text, computation: () => false });
  protected readonly savings = computed(() => {
    const offer = this.offer();
    return offer.kind === "script" && offer.tokensPerRun
      ? t("cron.review.savings", { count: formatCompactTokenCount(offer.tokensPerRun) })
      : null;
  });
}

/** The runs, with what is running now, filters, further pages and what went wrong. */
@Component({
  selector: "app-cron-runs-section",
  imports: [
    CdsButton,
    CronConditionActivity,
    CronRunEntry,
    CronRunFilters,
    ErrorDetails,
    InlineAlert,
    Spinner,
    TranslatePipe,
  ],
  template: `
    @if (conditionActivity(); as activity) {
      <app-cron-condition-activity [activity]="activity" />
    }
    @if (props().highlightedRunId) {
      <div class="cron-linked-run">
        <span>{{ "cron.linkedRun.label" | t }}</span>
        <cds-button
          kind="ghost"
          size="sm"
          (click)="props().onRunsFiltersChange({ cronRunsRunId: null })"
          >{{ "cron.linkedRun.showAll" | t }}</cds-button
        >
      </div>
    }
    <app-cron-run-filters
      class="cron-run-filters"
      [attr.id]="filtersId() ?? null"
      [hidden]="!filtersOpen()"
      [props]="props()"
    />
    @if (props().runs.length === 0 && inProgress().length === 0) {
      @switch (emptyState()) {
        @case ("loading") {
          <div class="cron-empty-state" role="status" data-test-id="cron-runs-loading">
            <div class="cron-help">{{ "cron.runs.loading" | t }}</div>
          </div>
        }
        @case ("no-match") {
          <div class="cron-empty-state cron-runs__empty">
            <div class="cron-help">{{ "cron.runs.noMatching" | t }}</div>
          </div>
        }
        @case ("empty") {
          <div class="cron-empty-state">
            <div class="cron-empty-state__title">
              {{
                (conditionActivity() ? "cron.runs.emptyConditionTitle" : "cron.runs.emptyTitle") | t
              }}
            </div>
            @if (emptyText(); as text) {
              <div class="cron-help">{{ text }}</div>
            }
          </div>
        }
      }
    } @else {
      <div class="cron-runs__list">
        @for (row of rows(); track row.key) {
          @if (row.entry) {
            <app-cron-run-entry
              [entry]="row.entry"
              [formatTimestamp]="formatTimestamp()"
              [highlightedRunId]="props().highlightedRunId"
              [showJobName]="showJobName()"
              [onRunMount]="props().onRunMount"
            />
          } @else {
            <div class="cron-run-entry cron-run-entry--running">
              <div class="cron-run-entry__header">
                <app-spinner />
                <span class="cron-run-entry__title">
                  @if (showJobName()) {
                    <span class="cron-run-entry__job">{{
                      row.running.displayName ?? row.running.name
                    }}</span>{{ " · " }}
                  }
                  <span class="cron-run-entry__status">{{
                    "cron.runs.runStatusRunning" | t
                  }}</span></span
                >
                <span class="cron-run-entry__facts"></span>
                <span class="cron-run-entry__time">{{
                  formatTimestamp()(row.running.runningAtMs)
                }}</span>
              </div>
            </div>
          }
        }
      </div>
    }
    @if (failure(); as failure) {
      <app-inline-alert tone="danger" [heading]="failure.heading">
        <app-error-details [error]="failure.detail" />
        @if (failure.canRetry) {
          <cds-button
            data-alert-action
            kind="tertiary"
            size="sm"
            data-test-id="cron-runs-retry"
            (click)="props().onRetryRuns()"
            >{{ "common.retry" | t }}</cds-button
          >
        }
      </app-inline-alert>
    }
    @if (props().runsHasMore && props().runsState !== "failed") {
      <cds-button
        class="cron-load-more"
        kind="tertiary"
        size="sm"
        [disabled]="props().runsLoadingMore"
        (click)="props().onLoadMoreRuns()"
        >{{
          (props().runsLoadingMore ? "cron.runs.loading" : "cron.runs.loadMore") | t
        }}</cds-button
      >
    }
  `,
  styleUrls: ["../form/cron-fields.css", "./runs.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "cron-runs",
    "[attr.aria-busy]": 'props().runsState === "pending" || props().runsState === "refreshing"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronRunsSection {
  readonly props = input.required<CronRunsProps>();
  readonly conditionActivity = input<CronConditionActivityFacts>();
  readonly emptyHint = input<string>();
  /** The runs of several automations are shown together. */
  readonly showJobName = input(false, { transform: flag });
  readonly filtersId = input<string>();
  readonly filtersOpen = input(true);

  protected readonly formatTimestamp = computed(() =>
    createCompactMsFormatter(undefined, t("common.na")),
  );
  private readonly filtered = computed(() => {
    const { highlightedRunId, runsDeliveryStatuses, runsQuery, runsStatuses } = this.props();
    return Boolean(
      highlightedRunId ||
      runsQuery.trim() ||
      runsStatuses.length > 0 ||
      runsDeliveryStatuses.length > 0,
    );
  });
  /** Filters only know finished runs. */
  protected readonly inProgress = computed(() => {
    const { runsInProgress, runsSortDir } = this.props();
    const direction = runsSortDir === "asc" ? 1 : -1;
    return this.filtered()
      ? []
      : (runsInProgress ?? []).toSorted(
          (left, right) => direction * ((left.runningAtMs ?? 0) - (right.runningAtMs ?? 0)),
        );
  });
  protected readonly rows = computed(() => {
    const { runs, runsHasMore, runsSortDir } = this.props();
    const running = this.inProgress().map((job) => ({
      key: `running:${job.id}`,
      running: job,
      entry: undefined,
    }));
    const finished = runs.map((entry) => ({
      key: `${entry.jobId}:${entry.ts}:${entry.runId ?? ""}`,
      entry,
      running: undefined,
    }));
    if (runsSortDir === "desc") return [...running, ...finished];
    // Runs that are still to be loaded come before the ones in progress.
    return runsHasMore ? finished : [...finished, ...running];
  });
  protected readonly emptyState = computed(() => {
    const { runsState } = this.props();
    if (runsState === "pending") return "loading";
    if (runsState === "idle" || runsState === "failed") return null;
    return this.filtered() ? "no-match" : "empty";
  });
  protected readonly emptyText = computed(() => {
    const activity = this.conditionActivity();
    if (!activity) {
      return this.emptyHint() ?? (this.showJobName() ? t("cron.runs.emptyHint") : null);
    }
    const { checkCount } = activity;
    if (checkCount === 0) return t("cron.runs.emptyConditionUnchecked");
    return t(
      checkCount === 1 ? "cron.runs.emptyConditionHintOne" : "cron.runs.emptyConditionHint",
      { count: String(checkCount) },
    );
  });
  protected readonly failure = computed(() => {
    const { runsError, runsState } = this.props();
    if (runsState !== "failed" || !runsError) return null;
    const { detail, reason } = runsError;
    return {
      heading: t(`cron.runs.failure.${reason === "blocked" ? "load" : reason}`),
      detail: detail || null,
      canRetry: reason === "load" || reason === "more",
    };
  });
}

/** The history of one automation, or of all of them, below its heading. */
@Component({
  selector: "app-cron-run-history",
  imports: [
    CronReviewOfferAlert,
    CronRunsSection,
    IconButton,
    SettingsSectionHeader,
    TranslatePipe,
  ],
  template: `
    <app-settings-section-header [heading]="heading()">
      <button
        data-section-action
        appIconButton
        glyph="row"
        data-test-id="cron-runs-filters-toggle"
        [size]="28"
        [icon]="filterIcon"
        [label]="'cron.list.filters' | t"
        [attr.aria-expanded]="filtersOpen()"
        [attr.aria-controls]="filtersId"
        (click)="filtersOpen.set(!filtersOpen())"
      ></button>
    </app-settings-section-header>
    @if (offer(); as current) {
      <app-cron-review-offer [offer]="current.offer" [busy]="busy()" (apply)="current.apply()" />
    }
    <app-cron-runs-section
      [props]="props()"
      [conditionActivity]="conditionActivity()"
      [emptyHint]="emptyHint()"
      [showJobName]="showJobName()"
      [filtersId]="filtersId"
      [filtersOpen]="filtersOpen()"
    />
  `,
  host: {
    class: "settings-section cron-history",
    role: "region",
    "[attr.aria-label]": "heading()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronRunHistory {
  readonly props = input.required<
    CronRunsProps & Partial<Pick<CronProps, "canManageJob" | "onApplyReviewOffer">>
  >();
  readonly heading = input.required<string>();
  readonly job = input<CronJob>();
  readonly busy = input(false, { transform: flag });
  readonly showJobName = input(false, { transform: flag });
  readonly conditionActivity = input<CronConditionActivityFacts>();
  readonly emptyHint = input<string>();

  protected readonly filterIcon = filterIcon;
  protected readonly filtersId = `cron-run-filters-${(instances += 1)}`;
  /** Open from the start when something is filtered already. */
  protected readonly filtersOpen = linkedSignal({
    source: () => this.job()?.id,
    computation: () => untracked(() => hasActiveFilters(this.props())),
  });
  /** An offer counts only for the settings that it was made for. */
  protected readonly offer = computed(() => {
    const job = this.job();
    const { canManageJob, onApplyReviewOffer } = this.props();
    const review = job?.state.review;
    const offer = review?.offer;
    return job &&
      offer &&
      review.configRevision === job.configRevision &&
      onApplyReviewOffer &&
      canManageJob?.(job) !== false
      ? { offer, apply: () => onApplyReviewOffer(job, offer) }
      : null;
  });
}

function hasActiveFilters(props: CronRunFilterProps): boolean {
  return (
    props.runsQuery.trim().length > 0 ||
    props.runsStatuses.length > 0 ||
    props.runsDeliveryStatuses.length > 0 ||
    props.runsSortDir === "asc"
  );
}
