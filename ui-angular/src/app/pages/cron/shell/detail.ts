import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import branch from "@carbon/icons/es/branch/16.js";
import play from "@carbon/icons/es/play/16.js";
import { GATEWAY_OWNER_PROFILE_ID } from "@openclaw/gateway-protocol/schema/user-profile-constants";
import type { CronJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { canExecuteCronJob } from "@ui/lib/cron/human-owner.ts";
import { isCronJobRunning, resolveCronJobAttention } from "@ui/lib/cron-status.ts";
import { formatCronCadence } from "@ui/lib/presenter.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { CronProps } from "../cron-props";
import { CronRunHistory, type CronRunningJob } from "../runs/run-history";
import { failedRunId } from "../state";
import { CronAttention, type CronAttentionFacts } from "./attention";
import {
  CronAdminNote,
  CronBackRow,
  CronBanners,
  CronEnabledSwitch,
  CronJobMenu,
} from "./controls";
import { CronEditor, CronEditorActions } from "./editor";
import { describeEditedOneShotStatus, describeJobNextRun, describeJobSchedule } from "./job-status";
import { CronSavedPrompt } from "./prompt";

registerEnglishCatalog(registerCronEnglish);

/** One automation: its form, or what it does with the history of its runs. */
@Component({
  selector: "app-cron-detail",
  imports: [
    CdsButton,
    CronAdminNote,
    CronAttention,
    CronBackRow,
    CronBanners,
    CronEditor,
    CronEditorActions,
    CronEnabledSwitch,
    CronJobMenu,
    CronRunHistory,
    CronSavedPrompt,
    IconDirective,
    InlineAlert,
    SettingsPage,
    TranslatePipe,
  ],
  templateUrl: "./detail.html",
  styleUrl: "./detail.css",
  host: {
    class: "cron-page cron-page--detail",
    "[class.cron-page--create]": 'props().mode === "create"',
    "[attr.data-panel-mode]": "props().mode",
    "[attr.data-view]": 'editing() ? "edit" : "detail"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CronDetail {
  readonly props = input.required<CronProps>();

  protected readonly branch = branch;
  protected readonly play = play;
  protected readonly phoneLayout = mediaQuery(NARROW);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>("heading");

  protected readonly job = computed(
    () => {
      const { editingJob, mode, transferConflict } = this.props();
      return mode === "job" ? (transferConflict ?? editingJob ?? undefined) : undefined;
    },
    // The state changes a job in place.
    { equal: () => false },
  );
  protected readonly editing = computed(() => {
    const { detailTab, mode } = this.props();
    return mode !== "job" || detailTab !== "history";
  });
  protected readonly title = computed(() => {
    const { canManage, form, mode } = this.props();
    const job = this.job();
    if (mode !== "job") return t("cron.detail.newTitle");
    return this.editing() && canManage
      ? t("cron.detail.editTitle")
      : (job?.displayName ?? job?.name ?? form.name);
  });
  protected readonly subtitle = computed(() => {
    const job = this.job();
    if (!job || this.editing()) return null;
    const cadence =
      job.schedule.kind === "event" ? describeJobSchedule(job) : formatCronCadence(job);
    return `${cadence} · ${describeJobNextRun(job)}`;
  });
  protected readonly description = computed(() =>
    this.editing() ? undefined : this.job()?.description?.trim(),
  );
  protected readonly editStatus = computed(() =>
    this.editing() ? describeEditedOneShotStatus(this.job(), this.props().form) : undefined,
  );
  /** On a phone the form has its own actions, at its end. */
  protected readonly actionsJob = computed(() =>
    this.editing() && this.phoneLayout() ? undefined : this.job(),
  );
  protected readonly canRun = computed(() => {
    const job = this.job();
    return Boolean(
      job &&
      canExecuteCronJob(this.props().gateway, job) &&
      (job.enabled || job.payloadSource?.kind !== "scriptCopy"),
    );
  });

  protected readonly transfer = computed(() => {
    const { gateway, onAcceptTransfer, ownerOptions, sharedOwnerVerificationUnavailable } =
      this.props();
    const job = this.job();
    const pending = job?.pendingOwnerProfileId;
    if (!job || !pending) return null;
    const text = job.transferBlockedBySuspension
      ? "cron.form.transferSuspended"
      : pending !== GATEWAY_OWNER_PROFILE_ID
        ? "cron.form.transferOffered"
        : sharedOwnerVerificationUnavailable
          ? "cron.form.sharedTransferUnavailable"
          : "cron.form.sharedTransferOffered";
    const name = ownerOptions?.find(({ value }) => value === pending)?.label ?? pending;
    return {
      text: t(text, { name }),
      action:
        gateway && onAcceptTransfer
          ? {
              label:
                pending === gateway.snapshot.selfUser?.id
                  ? "cron.form.acceptTransfer"
                  : "cron.form.cancelTransfer",
              run: () => onAcceptTransfer(job),
            }
          : null,
    };
  });

  protected readonly attention = computed((): CronAttentionFacts | null => {
    const job = this.job();
    const kind = job && resolveCronJobAttention(job);
    return job && kind
      ? { job, kind, runId: (kind === "error" && failedRunId(job)) || null }
      : null;
  });
  protected readonly conditionActivity = computed(() => {
    const job = this.job();
    return job?.trigger
      ? {
          checkCount: job.state?.triggerEvalCount ?? 0,
          lastCheckedAtMs: job.state?.lastTriggerEvalAtMs,
          lastFiredAtMs: job.state?.lastTriggerFireAtMs,
        }
      : undefined;
  });
  protected readonly emptyHint = computed(() => {
    const job = this.job();
    return this.props().canManage &&
      job?.payloadSource?.kind === "scriptCopy" &&
      job.payloadSource.runAsProfileId &&
      !job.enabled &&
      job.state.lastRunAtMs === undefined
      ? t("cron.runs.turnOnCopy")
      : undefined;
  });
  protected readonly history = computed(() => {
    const job = this.job();
    return { ...this.props(), runsInProgress: job && isCronJobRunning(job) ? [running(job)] : [] };
  });

  constructor() {
    // What had the focus is gone after "Edit", "Save" and "Cancel".
    let shown: boolean | undefined;
    afterRenderEffect(() => {
      const editing = this.editing();
      const changed = shown !== undefined && shown !== editing;
      shown = editing;
      const { activeElement } = document;
      if (changed && (!activeElement || activeElement === document.body)) {
        untracked(this.heading).nativeElement.focus({ preventScroll: true });
      }
    });
  }

  protected reviewRun(cronRunsRunId: string): void {
    this.props().onRunsFiltersChange({ cronRunsRunId });
  }
}

function running({ displayName, id, name, state }: CronJob): CronRunningJob {
  return { id, name, displayName, runningAtMs: state.runningAtMs };
}
