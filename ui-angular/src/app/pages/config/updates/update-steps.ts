import { isUpdateRepairRun } from "@openclaw-src/infra/update-run-record.ts";
import type { UpdateRunPhase, UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import { projectUpdateRunTiming } from "@openclaw-src/infra/update-run-timing.ts";
import { formatUpdateRunDuration } from "@ui/app/update-run-projection.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { registerUpdateHistoryEnglish } from "@ui/i18n/locales/en-update-history.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerUpdateActionsEnglish);
registerEnglishCatalog(registerUpdateHistoryEnglish);

const STEPS = ["prepare", "check", "restart", "verify"] as const;
type Step = (typeof STEPS)[number];
const STEP_OF: ReadonlyMap<string, Step> = new Map(
  Object.entries({
    requested: "prepare",
    staging: "prepare",
    validating: "check",
    repairing: "check",
    activating: "restart",
    restarting: "restart",
    verifying: "verify",
  } satisfies Partial<Record<UpdateRunPhase, Step>>),
);

export type UpdateStepView = {
  readonly step: Step;
  readonly status: "done" | "current" | "failed" | "todo";
  readonly title: string;
  readonly detail: string;
  /** The detail counts up. Screen readers must not announce every second. */
  readonly timer: boolean;
};

type ProjectedStep = Pick<UpdateStepView, "step" | "status"> & {
  readonly ms: number | undefined;
  readonly openAt: number | undefined;
};

function projectSteps(run: UpdateRunRecord): ProjectedStep[] {
  const timing = projectUpdateRunTiming(run);
  const current = run.status === "running" ? (STEP_OF.get(run.phase) ?? "verify") : undefined;
  const steps = STEPS.map((step): ProjectedStep => {
    const phases = timing.phases.filter((phase) => STEP_OF.get(phase.step) === step);
    let ms: number | undefined;
    let openAt: number | undefined;
    for (const { span } of phases) {
      if (span.state === "measured") {
        ms = (ms ?? 0) + span.ms;
      } else if (span.state === "open") {
        openAt ??= span.startedAtMs;
      }
    }
    const status = phases.some((phase) => phase.status === "failed")
      ? "failed"
      : step === current
        ? "current"
        : phases.some((phase) => phase.status === "completed" || phase.status === "skipped")
          ? "done"
          : "todo";
    return { step, status, ms, openAt };
  });
  const last =
    run.status === "succeeded" && !isUpdateRepairRun(run)
      ? steps.length
      : steps.findLastIndex((step) => step.status !== "todo");
  return steps.map((step, index) =>
    step.status === "todo" && index < last ? { ...step, status: "done" } : step,
  );
}

export type UpdateStepsContext = {
  /** Default: the clock at the time of the call. */
  readonly nowMs?: number | undefined;
  readonly connected?: boolean;
  /** False: the run was read earlier and is not followed at present. */
  readonly live?: boolean;
  readonly restartScheduled?: boolean;
};

function describeCurrentStep(
  { step, openAt }: ProjectedStep,
  { nowMs = Date.now(), connected, live, restartScheduled }: UpdateStepsContext,
): Pick<UpdateStepView, "detail" | "timer"> {
  const text = (detail: string) => ({ detail, timer: false });
  if (step === "restart" && restartScheduled) {
    return text(t("updates.run.waitingToRestart"));
  }
  if (step === "restart" && !connected) {
    return text(t("updates.history.step.gatewayOffline"));
  }
  if (live === false) {
    return text(t("updates.run.step.in_progress"));
  }
  return openAt !== undefined && nowMs >= openAt
    ? {
        detail: t("updates.history.step.soFar", {
          duration: formatUpdateRunDuration(nowMs - openAt),
        }),
        timer: true,
      }
    : text(t("updates.history.step.gatewayUp"));
}

function describeStep(run: UpdateRunRecord, { step, status, ms }: ProjectedStep): string {
  const restart = step === "restart";
  if (status === "failed") {
    return ms === undefined
      ? t("updates.history.step.failed")
      : t("updates.history.step.failedAfter", { duration: formatUpdateRunDuration(ms) });
  }
  if (status === "done") {
    if (restart && typeof run.downtimeMs === "number") {
      return t("updates.history.step.offlineFor", {
        duration: formatUpdateRunDuration(run.downtimeMs),
      });
    }
    return ms === undefined ? t("updates.history.step.done") : formatUpdateRunDuration(ms);
  }
  return run.status === "running"
    ? t(restart ? "updates.history.step.gatewayOffline" : "updates.history.step.gatewayUp")
    : t("updates.history.step.didntRun");
}

/** The four steps of an update that people see, from the phases that the gateway records. */
export function updateSteps(
  run: UpdateRunRecord,
  context: UpdateStepsContext = {},
): readonly UpdateStepView[] {
  return projectSteps(run).map((step) => ({
    step: step.step,
    status: step.status,
    title: t(`updates.history.step.${step.step}`),
    ...(step.status === "current"
      ? describeCurrentStep(step, context)
      : { detail: describeStep(run, step), timer: false }),
  }));
}
