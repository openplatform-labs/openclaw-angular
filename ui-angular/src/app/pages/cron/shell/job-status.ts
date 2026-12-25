import type { CronJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { hasUnchangedCronSchedule } from "@ui/lib/cron/form-schedule.ts";
import { isCronJobRunning } from "@ui/lib/cron-status.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatMs, formatRelativeTimestamp } from "@ui/lib/format.ts";
import { formatCronSchedule } from "@ui/lib/presenter.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { CronFormState, CronProps } from "../cron-props";

registerEnglishCatalog(registerCronEnglish);

/** With whose rights the copy of a script runs. */
export function describeScriptCopy(
  job: CronJob | null | undefined,
  owners: CronProps["ownerOptions"],
): string | undefined {
  const source = job?.payloadSource;
  if (source?.kind !== "scriptCopy") return undefined;
  if (!source.runAsProfileId) return t("cron.form.scriptCopyNeedsPermissions");
  const name = owners?.find((owner) => owner.value === source.runAsProfileId)?.label;
  return name && name !== source.runAsProfileId
    ? t("cron.form.scriptCopyRunsAs", { name })
    : t("cron.form.scriptCopyRunsAsCreator");
}

export function describeJobSchedule(job: CronJob): string {
  if (job.schedule.kind !== "event") return formatCronSchedule(job);
  const { source, options } = job.schedule;
  return source === "mcp-events"
    ? t("cron.events.summary", {
        server: typeof options.server === "string" ? options.server : "",
        name: typeof options.name === "string" ? options.name : "",
      })
    : `${t("cron.events.label")}: ${source}`;
}

export function describeJobNextRun(job: CronJob, absolute = false): string {
  if (isCronJobRunning(job)) return t("cron.runs.runStatusRunning");
  if (job.state?.autoDisabled) return t("cron.attention.noNextRun");
  if (!job.enabled) {
    return t(job.state.oneShotEnded === true ? "cron.form.noNextRun" : "cron.list.paused");
  }
  const waiting = job.state?.admissionDeferred;
  if (waiting) {
    return t("cron.jobState.waiting", {
      reason: formatUiExternalText(waiting.reason),
      since: formatMs(waiting.sinceMs),
    });
  }
  const next = job.state?.nextRunAtMs;
  if (next === undefined) return t("cron.form.noNextRun");
  return absolute
    ? t("cron.form.nextRunAt", { at: formatMs(next) })
    : t("cron.jobState.nextRelative", { at: formatRelativeTimestamp(next) });
}

/** Only when it says more than the date that the form shows already. */
export function describeEditedOneShotStatus(
  job: CronJob | undefined,
  form: CronFormState,
): string | undefined {
  if (job?.schedule.kind !== "at" || !hasUnchangedCronSchedule(form, job)) return undefined;
  const status = describeJobNextRun(job, true);
  return status === t("cron.form.nextRunAt", { at: formatMs(Date.parse(job.schedule.at)) })
    ? undefined
    : status;
}
