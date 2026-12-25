import { signal } from "@angular/core";
import type {
  CronJobsScheduleKindFilter,
  CronJobsTriggerFilter,
  CronRunStatus,
  CronSortDir,
} from "@ui/api/types.ts";
import type { AutomationGroup } from "@ui/lib/cron/automation-groups.ts";

/** Signal version of ui/src/lib/cron/automations-filter.ts with the same exports. */
export type AutomationsFilter = {
  /** Undefined follows the selected agent, null shows the automations of all agents. */
  agentId?: string | null;
  status: "all" | AutomationGroup;
  scheduleKind: CronJobsScheduleKindFilter;
  lastRun: "all" | CronRunStatus | "unknown";
  trigger: CronJobsTriggerFilter;
  sort: "name" | "nextRunAtMs" | "updatedAtMs";
  sortDir: CronSortDir;
};

export const DEFAULT_AUTOMATIONS_FILTER: AutomationsFilter = {
  status: "all",
  scheduleKind: "all",
  lastRun: "all",
  trigger: "all",
  sort: "name",
  sortDir: "asc",
};

const filter = signal(DEFAULT_AUTOMATIONS_FILTER);
export const automationsFilter = filter.asReadonly();

export function setAutomationsFilter(next: AutomationsFilter): void {
  filter.set(next);
}

const CHOICES = ["status", "scheduleKind", "lastRun", "trigger", "sort", "sortDir"] as const;

export function automationsFiltered(): boolean {
  const current = automationsFilter();
  return (
    current.agentId !== undefined ||
    CHOICES.some((key) => current[key] !== DEFAULT_AUTOMATIONS_FILTER[key])
  );
}
