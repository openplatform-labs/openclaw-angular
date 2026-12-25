import type {
  UpdateReportResult,
  UpdateRunChangedEvent,
  UpdateRunRecord,
  UpdateRunsGetResult,
  UpdateRunsListResult,
  UpdateStatusResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  DAY,
  digest,
  type Emit,
  isRecord,
  type Json,
  MINUTE,
  Refusal,
  SECOND,
  text,
  wait,
  type World,
} from "./kit.ts";

const VERSION = "2026.8.1";
const PHASES = [
  "requested",
  "staging",
  "validating",
  "activating",
  "restarting",
  "verifying",
] as const;

const record = (
  runId: string,
  at: number,
  more: Partial<UpdateRunRecord> & Pick<UpdateRunRecord, "trigger" | "status">,
): UpdateRunRecord => ({
  runId,
  createdAtMs: at,
  updatedAtMs: at + 2 * MINUTE,
  phase: "finished",
  reason: null,
  origin: {},
  target: { channel: "stable", kind: "package", version: VERSION },
  before: { version: "2026.7.4" },
  after: { version: VERSION },
  steps: ["staging", "validating", "activating", "restarting", "verifying"].map((step, index) => ({
    step,
    status: "completed" as const,
    startedAtMs: at + index * 20 * SECOND,
    endedAtMs: at + (index + 1) * 20 * SECOND,
  })),
  verification: { booted: true, runningVersion: VERSION, versionMatch: true, readyz: true },
  repair: [],
  confirmedAtMs: at + 3 * MINUTE,
  finishedAtMs: at + 2 * MINUTE,
  downtimeMs: 14 * SECOND,
  ...more,
});

/** Updates of the Gateway. An update runs through its phases, but the mock stays the same. */
export function updateAnswers(world: World): Answers {
  const { now } = world;
  const failedAt = now - 9 * DAY;
  let runs: UpdateRunRecord[] = [
    record("5b1c7a52-6f0e-4f3b-9a55-1f6f3f0b7a01", now - 3 * DAY, {
      trigger: "cli",
      status: "succeeded",
    }),
    record("5b1c7a52-6f0e-4f3b-9a55-1f6f3f0b7a02", failedAt, {
      trigger: "control-ui",
      status: "failed",
      reason: "global-install-failed",
      after: { version: "2026.7.4" },
      steps: [
        { step: "staging", status: "completed", startedAtMs: failedAt, endedAtMs: failedAt + SECOND },
        {
          step: "activating",
          status: "failed",
          startedAtMs: failedAt + SECOND,
          endedAtMs: failedAt + 40 * SECOND,
          exitCode: 243,
          stderrTail: "npm error code EACCES\nnpm error path /usr/local/lib/node_modules/openclaw\n",
          detail: "The package folder is not writable.",
        },
      ],
      verification: { booted: true, runningVersion: "2026.7.4", versionMatch: false },
      downtimeMs: null,
    }),
    record("5b1c7a52-6f0e-4f3b-9a55-1f6f3f0b7a03", now - 24 * DAY, {
      trigger: "campaign",
      status: "succeeded",
      target: { channel: "stable", kind: "package", version: "2026.7.4" },
      before: { version: "2026.7.1" },
      after: { version: "2026.7.4" },
      verification: { booted: true, runningVersion: "2026.7.4", versionMatch: true },
    }),
  ];
  const reported = new Set<string>();

  async function channel(): Promise<{ channel: "stable" | "beta" | "dev"; autoEnabled: boolean }> {
    const { config } = await world.ask("config.get");
    const update: Json = isRecord(config) && isRecord(config.update) ? config.update : {};
    const auto = isRecord(update.auto) ? update.auto : {};
    return {
      channel: update.channel === "beta" || update.channel === "dev" ? update.channel : "stable",
      autoEnabled: auto.enabled === true,
    };
  }
  const schedule = async () => ({
    ...(await channel()),
    install: { kind: "package" as const },
  });
  const status = async (): Promise<UpdateStatusResult> => {
    const [last] = runs;
    const plan = await schedule();
    return {
      sentinel: null,
      updateAvailable: null,
      effectiveChannel: plan.channel,
      schedule: plan,
      ...(last?.status === "running" ? { activeRun: last } : last ? { lastRun: last } : {}),
    };
  };

  function change(runId: string, changes: Partial<UpdateRunRecord>, emit: Emit): void {
    runs = runs.map((run) =>
      run.runId === runId ? { ...run, ...changes, updatedAtMs: Date.now() } : run,
    );
    const changed = runs.find((run) => run.runId === runId);
    if (!changed) return;
    const { phase, status: state, updatedAtMs } = changed;
    emit("update.run.changed", {
      runId,
      phase,
      status: state,
      updatedAtMs,
    } satisfies UpdateRunChangedEvent);
  }
  async function run(runId: string, startedAt: number, emit: Emit): Promise<void> {
    const steps: UpdateRunRecord["steps"] = [];
    for (const phase of PHASES) {
      const step = { step: phase, startedAtMs: Date.now() };
      change(runId, { phase, steps: [...steps, { ...step, status: "in_progress" }] }, emit);
      await wait(1500);
      steps.push({ ...step, status: "completed", endedAtMs: Date.now() });
    }
    const finishedAtMs = Date.now();
    change(
      runId,
      {
        phase: "finished",
        status: "succeeded",
        steps,
        verification: { booted: true, runningVersion: VERSION, versionMatch: true, readyz: true },
        finishedAtMs,
        downtimeMs: Math.min(3 * SECOND, finishedAtMs - startedAt),
      },
      emit,
    );
  }

  return {
    "update.status": status,
    "update.run": (_params, emit) => {
      const [last] = runs;
      if (last?.status === "running") {
        return { ok: true, runId: last.runId, result: {}, restart: { coalesced: true } };
      }
      const startedAt = Date.now();
      const runId = crypto.randomUUID();
      runs = [
        record(runId, startedAt, {
          trigger: "control-ui",
          status: "running",
          phase: "requested",
          updatedAtMs: startedAt,
          before: { version: VERSION },
          steps: [],
          verification: {},
          confirmedAtMs: null,
          finishedAtMs: null,
          downtimeMs: null,
        }),
        ...runs,
      ];
      void run(runId, startedAt, emit);
      return { ok: true, runId, result: { status: "ok", mode: "global" } };
    },
    "update.hold": async () => ({ ok: false, schedule: await schedule() }),
    "update.runs.list": ({ limit }) =>
      ({
        runs: runs.slice(0, typeof limit === "number" ? limit : 20),
      }) satisfies UpdateRunsListResult,
    "update.runs.get": (params) => {
      const found = runs.find((entry) => entry.runId === text(params, "runId")) ?? null;
      return {
        run: found,
        ...(params.debugReport === true && found
          ? { debugReport: JSON.stringify(found, null, 2).slice(0, 8000) }
          : {}),
      } satisfies UpdateRunsGetResult;
    },
    "update.report": (params) => {
      const attemptId = text(params, "attemptId");
      const previewDigest = digest(attemptId);
      if (params.action !== "submit") {
        return {
          status: "ready",
          attemptId,
          title: "Update failed: global-install-failed",
          body: "**Reason:** `global-install-failed`\n\n**Step:** activating\n\n**Platform:** macOS arm64\n",
          previewDigest,
        } satisfies UpdateReportResult;
      }
      if (params.previewDigest !== previewDigest) {
        throw new Refusal("The report changed since the preview.");
      }
      const url = "https://github.com/openclaw/openclaw/issues/1";
      if (reported.has(attemptId)) {
        return {
          status: "duplicate",
          message: "This failure was reported before.",
          url,
        } satisfies UpdateReportResult;
      }
      reported.add(attemptId);
      return { status: "created", url } satisfies UpdateReportResult;
    },
  };
}
