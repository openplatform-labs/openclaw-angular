import type { CronDeliveryStatus, CronRunLogEntry, CronRunsStatusValue } from "@ui/api/types.ts";
import { registerCronEnglish } from "@ui/i18n/locales/en-cron.ts";
import { formatDurationCompact, formatDurationHuman } from "@ui/lib/format-duration.ts";
import { formatUiExternalText } from "@ui/lib/format-error.ts";
import { formatCompactTokenCount } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerCronEnglish);

export const RUN_STATUS_LABELS = new Map<CronRunsStatusValue, string>([
  ["ok", "cron.runs.runStatusOk"],
  ["error", "cron.runs.runStatusError"],
  ["skipped", "cron.runs.runStatusSkipped"],
]);

export const RUN_DELIVERY_LABELS = new Map<CronDeliveryStatus, string>([
  ["delivered", "cron.runs.deliveryDelivered"],
  ["not-delivered", "cron.runs.deliveryNotDelivered"],
  ["unknown", "cron.runs.deliveryUnknown"],
  ["not-requested", "cron.runs.deliveryNotRequested"],
]);

/** The run did its work, but a result that somebody has to get did not arrive. */
function requiredDeliveryFailed(entry: CronRunLogEntry): boolean {
  return (
    entry.status === "ok" &&
    entry.completionStatus === "failed" &&
    entry.deliveryStatus === "not-delivered"
  );
}

function executionLabel({ result, status }: CronRunLogEntry): string {
  return status === "ok" && result
    ? t(`cron.result.${result.outcome}`)
    : t((status && RUN_STATUS_LABELS.get(status)) ?? "cron.runs.runStatusUnknown");
}

function statusLabel(entry: CronRunLogEntry): string {
  if (requiredDeliveryFailed(entry)) return t("cron.runs.deliveryNotDelivered");
  const label = executionLabel(entry);
  const { completionStatus, status } = entry;
  if (status !== "ok" || (completionStatus !== "failed" && completionStatus !== "unknown")) {
    return label;
  }
  const completion =
    completionStatus === "failed" ? "cron.runs.runStatusError" : "cron.runs.runStatusUnknown";
  return `${label} · ${t(completion)}`;
}

function usageLabel({ usage }: CronRunLogEntry): string | null {
  if (usage?.total_tokens !== undefined) {
    return t("cron.runEntry.tokens", { count: formatCompactTokenCount(usage.total_tokens) });
  }
  return usage?.input_tokens !== undefined && usage.output_tokens !== undefined
    ? t("cron.runEntry.inputOutputTokens", {
        input: formatCompactTokenCount(usage.input_tokens),
        output: formatCompactTokenCount(usage.output_tokens),
      })
    : null;
}

function durationLabel({ durationMs }: CronRunLogEntry): string | null {
  return durationMs === undefined
    ? null
    : (formatDurationCompact(durationMs) ?? formatDurationHuman(durationMs, t("common.na")));
}

export type RunText = {
  readonly tone: "ok" | "danger" | "muted";
  readonly status: string;
  /** Duration, delivery, model and tokens, in one line. */
  readonly facts: string;
  /** Markdown. */
  readonly summary: string | undefined;
  readonly error: string;
  readonly deliveryError: string;
};

/** What the history says about a run. Tracks the locale. */
export function describeRun(entry: CronRunLogEntry): RunText {
  const conditionFailed = entry.status === "error" && entry.triggerFired === false;
  const deliveryFailed = requiredDeliveryFailed(entry);
  const error = formatUiExternalText(entry.error);
  const deliveryText = formatUiExternalText(entry.deliveryError);
  const deliveryError = deliveryText === error ? "" : deliveryText;
  const suppression = formatUiExternalText(entry.deliverySuppressionReason);

  const deliveryStatus = entry.deliveryStatus ?? "not-requested";
  const deliveryLabel = RUN_DELIVERY_LABELS.get(deliveryStatus);
  const delivery =
    !deliveryLabel || (deliveryStatus === "unknown" && !deliveryError) ? null : t(deliveryLabel);

  const outcome = entry.result?.outcome;
  const quiet = outcome !== undefined && outcome !== "progress" && outcome !== "done";
  const tone =
    conditionFailed || entry.status === "error" || deliveryFailed
      ? "danger"
      : !quiet && entry.status === "ok" && entry.completionStatus !== "failed"
        ? "ok"
        : "muted";

  return {
    tone,
    status: conditionFailed ? t("cron.runEntry.conditionCheckFailed") : statusLabel(entry),
    facts: [
      durationLabel(entry),
      deliveryFailed ? executionLabel(entry) : delivery,
      suppression ? t("cron.runEntry.deliverySuppression", { reason: suppression }) : null,
      entry.model,
      entry.provider,
      usageLabel(entry),
    ]
      .filter(Boolean)
      .join(" · "),
    summary: (entry.status === "ok" ? entry.result?.summary : undefined) ?? entry.summary,
    error,
    deliveryError,
  };
}
