import type { ProgressCardStep } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ToolCard, ToolCardOutcome } from "@ui/lib/chat/chat-types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

function progressSteps(value: unknown): ProgressCardStep[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((entry) => {
    const step = asNullableRecord(entry);
    if (
      typeof step?.step !== "string" ||
      (step.status !== "pending" && step.status !== "in_progress" && step.status !== "completed")
    ) {
      return [];
    }
    return [{ step: step.step, status: step.status }];
  });
}

/** One line for a call of `progress_card`, whose content appears above the composer. */
export function progressReceiptLabel(card: ToolCard, outcome: ToolCardOutcome): string {
  if (outcome === "skipped" || outcome === "failed") {
    return t(`sessionProgressCard.receipt.${outcome}`);
  }
  if (outcome === "running") {
    return t("sessionProgressCard.receipt.updating");
  }
  const args = asNullableRecord(card.args);
  const steps = progressSteps(args?.plan);
  if (steps.length > 0) {
    const current =
      steps.find((step) => step.status === "in_progress") ??
      steps.find((step) => step.status === "pending") ??
      steps.findLast((step) => step.status === "completed");
    return t("sessionProgressCard.receipt.updated", {
      completed: String(steps.filter((step) => step.status === "completed").length),
      current: current?.step ?? "",
      total: String(steps.length),
    });
  }
  return typeof args?.markdown === "string" && args.markdown.trim()
    ? t("sessionProgressCard.receipt.noteUpdated")
    : t("sessionProgressCard.receipt.cleared");
}
