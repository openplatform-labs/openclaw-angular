import type { CronCompactJob } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { hasMissedCronDelivery } from "@ui/lib/cron-status.ts";
import { automationGroups } from "@ui/lib/cron/automation-groups.ts";
import { createCompactMsFormatter, createMsFormatter } from "@ui/lib/format.ts";
import { formatCronCadence } from "@ui/lib/presenter.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { AutomationsFilter } from "./substitutes/automations-filter";

registerEnglishCatalog(registerCronEnglish);

export const SIDEBAR_AUTOMATION_GROUPS = ["attention", "results", ...automationGroups] as const;
export type SidebarAutomationGroup = (typeof SIDEBAR_AUTOMATION_GROUPS)[number];

const formatLastRun = createCompactMsFormatter();
const formatTimeToday = createMsFormatter({ hour: "numeric", minute: "2-digit" });
const formatLaterDay = createMsFormatter({ month: "short", day: "numeric" });

export const automationName = (job: CronCompactJob) => job.displayName ?? job.name;

/** Its last run failed, or that made the Gateway switch it off. */
export const automationFailed = (job: CronCompactJob) =>
  Boolean(job.autoDisabled) || job.lastRunStatus === "error";

export const automationNeedsAttention = (job: CronCompactJob) =>
  automationFailed(job) || (job.enabled && hasMissedCronDelivery(job));

export function automationGroupLabel(group: SidebarAutomationGroup): string {
  switch (group) {
    case "attention":
      return t("chat.sessionDetails.automationAttention");
    case "results":
      return t("cron.list.unread");
    default:
      return t(`cron.tabs.${group}`);
  }
}

/** The second line of a row. */
export function automationByline(job: CronCompactJob, group: SidebarAutomationGroup): string {
  const parts = group === "results" ? [job.lastMeaningfulResult?.summary] : schedule(job, group);
  return [job.reauthorizationRequired && t("cron.attention.reauthorizationRequired"), ...parts]
    .filter(Boolean)
    .join(" · ");
}

function schedule(job: CronCompactJob, group: SidebarAutomationGroup): (string | undefined)[] {
  const ended = group === "history";
  const delivery =
    (job.enabled || ended) && job.runningAtMs === undefined && hasMissedCronDelivery(job)
      ? t("cron.runs.deliveryNotDelivered")
      : undefined;
  if (ended) {
    const last =
      job.lastRunAtMs == null
        ? t("cron.form.noNextRun")
        : t("cron.jobState.lastRunAt", { at: formatLastRun(job.lastRunAtMs) });
    return [delivery, last];
  }
  return [
    delivery,
    nextRun(job),
    job.schedule ? formatCronCadence({ schedule: job.schedule }) : undefined,
  ];
}

function nextRun(job: CronCompactJob): string | undefined {
  if (!job.enabled) {
    return t("cron.tabs.paused");
  }
  if (job.runningAtMs !== undefined) {
    return t("cron.runs.runStatusRunning");
  }
  if (!job.nextRunAtMs) {
    return undefined;
  }
  return new Date(job.nextRunAtMs).toDateString() === new Date().toDateString()
    ? t("cron.scheduleLabel.today", { time: formatTimeToday(job.nextRunAtMs) })
    : formatLaterDay(job.nextRunAtMs);
}

/** The rows that the filter leaves, in its order. The status of a row is up to the groups. */
export function filterAutomations(
  jobs: readonly CronCompactJob[],
  filter: AutomationsFilter,
): CronCompactJob[] {
  const { scheduleKind, lastRun, trigger, sort } = filter;
  const direction = filter.sortDir === "desc" ? -1 : 1;
  return jobs
    .filter(
      (job) =>
        (scheduleKind === "all" || job.scheduleKind === scheduleKind) &&
        (lastRun === "all" || (job.lastRunStatus ?? "unknown") === lastRun) &&
        (trigger === "all" || (trigger === "conditional") === Boolean(job.trigger)),
    )
    .toSorted((left, right) => {
      if (sort === "name") {
        return direction * automationName(left).localeCompare(automationName(right));
      }
      const [leftMs, rightMs] = [left[sort], right[sort]];
      return leftMs == null || rightMs == null
        ? Number(leftMs == null) - Number(rightMs == null)
        : direction * (leftMs - rightMs);
    });
}
