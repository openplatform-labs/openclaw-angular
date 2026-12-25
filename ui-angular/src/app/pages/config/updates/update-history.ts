import { effect, linkedSignal, signal, untracked, computed, type Signal } from "@angular/core";
import { isUpdateRepairRun, type UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import { projectUpdateRunTiming } from "@openclaw-src/infra/update-run-timing.ts";
import { isReportableUpdateRun } from "@openclaw-src/shared/update-outcome-classification.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { formatUpdateRunDuration } from "@ui/app/update-run-projection.ts";
import {
  describeUpdateFailure,
  hasFailedUpdateFollowUp,
  pluginRetryMessage,
  revision,
  updateAdvisories,
  updateDiagnostics,
  visibleUpdateSteps,
} from "@ui/app/update-run-report.ts";
import { registerUpdateHistoryEnglish } from "@ui/i18n/locales/en-update-history.ts";
import { formatDateMs, formatDateTimeMs } from "@ui/lib/format.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { updateSteps, type UpdateStepView } from "./update-steps";

registerEnglishCatalog(registerUpdateHistoryEnglish);

const RECENT = 3;

export type TimedUpdateRun = {
  readonly run: UpdateRunRecord;
  readonly totalMs: number | undefined;
  readonly downtimeMs: number | undefined;
  /** Some step after the request was recorded. */
  readonly staged: boolean;
  /** It changed something, failed or still runs. The others only found nothing new. */
  readonly attempt: boolean;
};

export function timeUpdateRun(run: UpdateRunRecord): TimedUpdateRun {
  const timing = projectUpdateRunTiming(run);
  const { before, after, target, status } = run;
  // Git updates within one version change only the commit, and after.sha is set on the first switch
  // only. An unrecorded starting commit counts as a change.
  const commit = after.sha ?? target.sha;
  return {
    run,
    totalMs: timing.total.state === "measured" ? timing.total.ms : undefined,
    downtimeMs: timing.downtime?.state === "measured" ? timing.downtime.ms : undefined,
    staged: timing.phases.some(
      (phase) => phase.step !== "requested" && phase.span.state !== "unrecorded",
    ),
    attempt:
      status === "running" ||
      isReportableUpdateRun(run) ||
      run.repair.length > 0 ||
      run.steps.some((step) => step.status === "failed") ||
      isUpdateRepairRun(run) ||
      (status === "succeeded" &&
        (!before.version ||
          !after.version ||
          before.version !== after.version ||
          (target.kind === "git" && Boolean(commit) && before.sha !== commit))),
  };
}

export type UpdateHistory =
  /** The gateway is not connected, or does not let this operator read the history. */
  | { readonly kind: "unavailable" }
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly error: unknown; readonly retry: () => void }
  | { readonly kind: "ready"; readonly runs: readonly TimedUpdateRun[] };

type Loaded = { readonly runs: readonly UpdateRunRecord[] } | { readonly error: unknown };

/**
 * The recorded updates, with the run that the page follows live in its current state. Read anew
 * only when that run is another one or settles. Needs an injection context.
 */
export function createUpdateHistory(
  input: () => {
    readonly client: GatewayBrowserClient | null | undefined;
    readonly latestRun: UpdateRunRecord | null;
    readonly full: boolean;
  },
): Signal<UpdateHistory> {
  const client = computed(() => input().client ?? null);
  const latestRun = computed(() => input().latestRun);
  const runId = computed(() => latestRun()?.runId);
  const status = computed(() => latestRun()?.status);
  const limit = computed(() => (input().full ? 100 : 25));
  const attempt = signal(0);
  // What was read stays during the next read, but not for another gateway.
  const loaded = linkedSignal<GatewayBrowserClient | null, Loaded | null>({
    source: client,
    computation: () => null,
  });

  effect((onCleanup) => {
    const owner = client();
    attempt();
    runId();
    status();
    const params = { limit: limit() };
    if (!owner) {
      return;
    }
    let current = true;
    onCleanup(() => (current = false));
    const settle = (result: Loaded) => {
      if (current) {
        loaded.set(result);
      }
    };
    untracked(() => owner.request<{ runs: UpdateRunRecord[] }>("update.runs.list", params)).then(
      ({ runs }) => settle({ runs }),
      (error: unknown) => settle({ error }),
    );
  });
  const retry = () => {
    loaded.set(null);
    attempt.update((count) => count + 1);
  };

  return computed((): UpdateHistory => {
    if (!client()) {
      return { kind: "unavailable" };
    }
    const result = loaded();
    if (!result) {
      return { kind: "loading" };
    }
    if ("error" in result) {
      return { kind: "error", error: result.error, retry };
    }
    const live = latestRun();
    const { runs } = result;
    const merged =
      live && !runs.some((run) => run.runId === live.runId)
        ? [live, ...runs]
        : runs.map((run) => (run.runId === live?.runId ? live : run));
    return { kind: "ready", runs: merged.map(timeUpdateRun) };
  });
}

export function updateTarget(run: UpdateRunRecord): string | undefined {
  return revision(run.target.version, run.target.sha, run.before.version) ?? run.target.tag;
}

export function formatUpdateTime(ms: number): string {
  return formatDateTimeMs(ms, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export type UpdateOutput = { readonly label: string; readonly text: string };

/** What the updater wrote, behind a disclosure. `shownNextAction` is not repeated there. */
export function updateOutput(run: UpdateRunRecord, shownNextAction?: string): UpdateOutput | null {
  const text = updateDiagnostics(run, visibleUpdateSteps(run), shownNextAction);
  if (!text) {
    return null;
  }
  const label =
    run.status === "failed" || run.status === "rolled-back"
      ? "updates.history.errorOutput"
      : run.steps.some((step) => step.step === "plugins" && step.status === "failed")
        ? "updates.history.pluginOutput"
        : "updates.history.output";
  return { label: t(label), text };
}

export type UpdateWarning = { readonly title: string; readonly message: string };

export function updateWarnings(run: UpdateRunRecord): readonly UpdateWarning[] {
  return updateAdvisories(visibleUpdateSteps(run));
}

export type PastUpdateView = {
  readonly runId: string;
  readonly tone: "ok" | "warn" | "danger" | "quiet";
  readonly icon: "alertTriangle" | "check" | "rotateCcw" | "x" | null;
  readonly title: string;
  readonly when: string;
  /** Why it failed, or what is left to do after it. */
  readonly body: string | null;
  readonly warnings: readonly UpdateWarning[];
  readonly meta: readonly string[];
  readonly details: {
    /** Null: the update did not get as far as a step. */
    readonly steps: readonly UpdateStepView[] | null;
    readonly output: UpdateOutput | null;
  };
};

function pastUpdateTitle(run: UpdateRunRecord, version: string | undefined, from?: string): string {
  const { status } = run;
  if (!version) {
    return status === "succeeded" || status === "running" || !from
      ? t(`updates.history.untargeted.${status}`)
      : t(`updates.history.untargetedFrom.${status}`, { version: from });
  }
  switch (status) {
    case "succeeded":
      return t(
        isUpdateRepairRun(run)
          ? "updates.history.repaired"
          : hasFailedUpdateFollowUp(run) && hasPluginFailure(run)
            ? "updates.history.partialTitle"
            : "updates.history.updated",
        { version },
      );
    case "rolled-back":
      return t("updates.history.rolledBack", { version });
    case "failed":
      return t("updates.history.failed", { version });
    case "skipped":
      return t("updates.history.skipped", { version });
    case "running":
      return t("updates.history.now.updatingTo", { target: version });
  }
}

function hasPluginFailure(run: UpdateRunRecord): boolean {
  return run.steps.some(
    (step) =>
      step.status === "failed" &&
      (step.step === "plugins" || step.failureFacts?.some((fact) => fact.check === "plugins")),
  );
}

export function describePastUpdate({
  run,
  totalMs,
  downtimeMs,
  staged,
}: TimedUpdateRun): PastUpdateView {
  const { before, after, target, status } = run;
  const failed = status === "failed" || status === "rolled-back";
  const partial = hasFailedUpdateFollowUp(run);
  const pluginRetry = partial ? pluginRetryMessage(run) : undefined;
  const version =
    status === "succeeded" && after.version
      ? revision(after.version, target.sha, before.version)
      : updateTarget(run);
  const from =
    before.version === (status === "succeeded" ? after.version : target.version)
      ? before.sha?.slice(0, 7)
      : (before.version ?? undefined);
  const followUp = partial
    ? (pluginRetry ??
      t(hasPluginFailure(run) ? "updates.history.partial" : "updates.history.followUp"))
    : null;
  return {
    runId: run.runId,
    tone: failed ? "danger" : partial ? "warn" : status === "skipped" ? "quiet" : "ok",
    icon: partial
      ? "alertTriangle"
      : status === "succeeded"
        ? "check"
        : status === "rolled-back"
          ? "rotateCcw"
          : failed
            ? "x"
            : null,
    title: pastUpdateTitle(run, version, from),
    when: formatUpdateTime(run.createdAtMs),
    body: failed ? describeUpdateFailure(run).summary : followUp,
    warnings: updateWarnings(run),
    meta: [
      from && version ? t("updates.history.from", { version: from }) : "",
      totalMs === undefined ? "" : formatUpdateRunDuration(totalMs),
      downtimeMs === undefined
        ? ""
        : t("updates.history.offline", { duration: formatUpdateRunDuration(downtimeMs) }),
      t(`updates.history.trigger.${run.trigger}`),
    ].filter(Boolean),
    details: {
      steps: staged ? updateSteps(run) : null,
      output: updateOutput(run, pluginRetry),
    },
  };
}

export type PastUpdatesView = {
  /** One group per month in the full history, else one without a heading. */
  readonly groups: readonly {
    readonly month: string | null;
    readonly updates: readonly PastUpdateView[];
  }[];
  /** Checks that found nothing new, folded into one line. */
  readonly quiet: { readonly title: string; readonly when: string } | null;
  readonly showAll: boolean;
  readonly empty: boolean;
};

const shortDate = (ms: number) => formatDateMs(ms, { month: "short", day: "numeric" });

function describeQuietRuns(runs: readonly TimedUpdateRun[]): PastUpdatesView["quiet"] {
  const last = runs[0];
  const first = runs.at(-1);
  if (!first || !last) {
    return null;
  }
  const from = shortDate(first.run.createdAtMs);
  const to = shortDate(last.run.createdAtMs);
  return {
    title:
      runs.length === 1
        ? t("updates.history.quietOne")
        : t("updates.history.quiet", { count: String(runs.length) }),
    when: from === to ? from : `${from} – ${to}`,
  };
}

export function describePastUpdates(
  history: readonly TimedUpdateRun[],
  { full, excludeRunId }: { readonly full: boolean; readonly excludeRunId?: string | undefined },
): PastUpdatesView {
  const quiet = history.filter((entry) => !entry.attempt);
  const attempts = history.filter(
    ({ attempt, run }) => attempt && run.status !== "running" && run.runId !== excludeRunId,
  );
  const months = Map.groupBy(attempts, ({ run }) =>
    formatDateMs(run.createdAtMs, { month: "long", year: "numeric" }),
  );
  return {
    groups: full
      ? [...months].map(([month, entries]) => ({ month, updates: entries.map(describePastUpdate) }))
      : [{ month: null, updates: attempts.slice(0, RECENT).map(describePastUpdate) }],
    quiet: describeQuietRuns(quiet),
    showAll: !full && history.length > 0,
    empty: full && attempts.length === 0 && quiet.length === 0,
  };
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/** Usual length of the last successful updates. Null: too few to tell. */
export function typicalUpdate(
  history: readonly TimedUpdateRun[],
): { readonly totalMs: number; readonly downtimeMs: number | undefined } | null {
  const recent = history
    .filter((entry) => entry.attempt && entry.run.status === "succeeded")
    .slice(0, 5);
  const round = (ms: number) => (ms < 60_000 ? ms : Math.round(ms / 60_000) * 60_000);
  const totals = recent.flatMap((entry) => entry.totalMs ?? []);
  const downtimes = recent.flatMap((entry) => entry.downtimeMs ?? []);
  return totals.length < 2
    ? null
    : {
        totalMs: round(median(totals)),
        downtimeMs: downtimes.length >= 2 ? round(median(downtimes)) : undefined,
      };
}
