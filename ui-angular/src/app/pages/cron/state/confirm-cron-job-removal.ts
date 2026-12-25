import type { CronJob } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { DialogService } from "../../../core/dialogs/dialog.service";

export function confirmCronJobRemoval(
  dialogs: Pick<DialogService, "confirm">,
  job: Pick<CronJob, "name" | "displayName">,
): Promise<boolean> {
  return dialogs.confirm({
    title: t("cron.actions.removeConfirmTitle", { name: job.displayName ?? job.name }),
    message: t("cron.actions.removeConfirmMessage"),
    confirmLabel: t("cron.actions.remove"),
    danger: true,
  });
}
