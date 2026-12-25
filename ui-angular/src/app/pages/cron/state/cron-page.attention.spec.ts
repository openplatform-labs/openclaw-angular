import type { CronJob, CronRunLogEntry } from "@ui/api/types.ts";
import { failedRunId } from "@ui/pages/cron/route-model.ts";
import {
  callsFor,
  createCronJob,
  cronRpc,
  cronRun,
  expectCalls,
  mountCronPage,
  runsResponse,
  settle,
  waitFor,
} from "./testing/cron-fixture";

function mountAttention(job: () => CronJob, runs: CronRunLogEntry[] = []) {
  const request = cronRpc({ "cron.get": job, "cron.runs": () => runsResponse(runs) });
  return { request, mounted: mountCronPage(request) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("updates the open job's result across quiet runs, recovery and errors", async () => {
  let job = createCronJob("source-check", {
    state: {
      lastRunStatus: "ok",
      lastRunAtMs: 10,
      lastMeaningfulResult: { outcome: "blocked", summary: "Source access required", atMs: 11 },
    },
  });
  const { mounted, request } = mountAttention(() => structuredClone(job));
  mounted.route("?job=source-check");
  await waitFor(() => expect(mounted.view.editingJob).not.toBeNull());
  const opened = mounted.cron.cronEditingJob;
  const shown = () => mounted.view.editingJob?.state;
  const publish = async (state: Partial<CronJob["state"]>) => {
    job = { ...job, state: { ...job.state, ...state }, updatedAtMs: job.updatedAtMs + 1 };
    mounted.gateway.emit("cron", {
      action: "finished",
      jobId: job.id,
      status: job.state.lastRunStatus,
      error: job.state.lastError,
      job: structuredClone(job),
    });
    await waitFor(() => expect(shown()).toEqual(job.state));
  };

  await publish({ lastRunAtMs: 20 });
  expect(shown()?.lastMeaningfulResult?.summary).toBe("Source access required");
  await publish({
    lastMeaningfulResult: { outcome: "blocked", summary: "Source permission expired", atMs: 35 },
  });
  await publish({
    lastMeaningfulResult: { outcome: "done", summary: "Source processed", atMs: 40 },
  });
  await publish({ lastRunStatus: "error", lastError: "Execution interrupted" });
  await publish({ lastError: "Retry budget exhausted" });
  expect(mounted.cron.cronEditingJob).toBe(opened);
  expect(mounted.markAutomationResultRead.mock.lastCall).toEqual(["source-check", 40]);
  expectCalls(request, ["cron.run", "cron.update"], 0);
});

it("reviews the failed run on request, without running the job", async () => {
  const job = createCronJob("failed-once", {
    schedule: { kind: "at", at: "2026-11-01T10:00:00.000Z" },
    state: { lastRunStatus: "error", lastRunAtMs: 10, lastError: "Interrupted" },
  });
  const { mounted, request } = mountAttention(
    () => job,
    [cronRun({ jobId: job.id, runId: "receipt-1", runAtMs: 10, ts: 11, status: "error" })],
  );
  mounted.route("?job=failed-once");
  await waitFor(() => expect(mounted.view.runs).toHaveLength(1));
  expect(mounted.view).toMatchObject({ detailTab: "history", highlightedRunId: null });
  mounted.page.actions.onRunsFiltersChange({ cronRunsRunId: failedRunId(job) });
  await waitFor(() => expect(mounted.view.highlightedRunId).toBe("cron:failed-once:10"));
  expect(mounted.search).toBe("?job=failed-once&run=cron%3Afailed-once%3A10");
  await waitFor(() =>
    expect(callsFor(request, "cron.runs").at(-1)?.[1]).toMatchObject({
      id: "failed-once",
      runId: "cron:failed-once:10",
    }),
  );
  expectCalls(request, ["cron.run", "cron.update"], 0);
});

it("keeps an explicit older run link instead of the latest failure", async () => {
  const job = createCronJob("failed-job", {
    state: { lastRunStatus: "error", lastRunAtMs: 20, lastError: "Latest failure" },
  });
  const { mounted, request } = mountAttention(() => job);
  mounted.route("?job=failed-job&run=older-receipt");
  await waitFor(() => expect(mounted.view.editingJob?.state.lastError).toBe("Latest failure"));
  await settle();
  expect(mounted.view.highlightedRunId).toBe("older-receipt");
  const runs = callsFor(request, "cron.runs").map(([, params]) => params);
  expect(runs.length).toBeGreaterThan(0);
  for (const params of runs) {
    expect(params).toMatchObject({ runId: "older-receipt" });
  }
});
