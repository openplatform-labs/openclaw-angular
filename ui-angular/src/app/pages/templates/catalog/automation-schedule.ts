import type { CronJob } from "@ui/api/types.ts";
import { sessionAutomationSchedule } from "@ui/lib/cron/session-automation-schedule.ts";

/**
 * Substitute for ui/src/lib/cron/session-automation-schedule-loader.ts, which loads the cron parser
 * separately. The pages that use it here are loaded on demand themselves.
 */
export function createSessionAutomationSchedule(): (schedule: CronJob["schedule"]) => string {
  return sessionAutomationSchedule;
}
