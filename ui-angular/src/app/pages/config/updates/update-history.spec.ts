import { signal } from "@angular/core";
import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createDebugReport } from "./debug-report";
import {
  createUpdateHistory,
  describePastUpdate,
  describePastUpdates,
  timeUpdateRun,
  typicalUpdate,
} from "./update-history";
import { updateSteps } from "./update-steps";

function mountHistory(client: GatewayBrowserClient | null, run: UpdateRunRecord | null) {
  const input = signal({ client, latestRun: run, full: false });
  const history = createRoot((dispose) => {
    onTestFinished(dispose);
    return createUpdateHistory(input);
  });
  flush();
  return {
    history,
    ids: () => {
      const read = history();
      return read.kind === "ready" ? read.runs.map((entry) => entry.run.runId) : read.kind;
    },
    update(this: void, next: Partial<ReturnType<typeof input>>) {
      input.update((current) => ({ ...current, ...next }));
      flush();
    },
  };
}

const finished = (patch: Partial<UpdateRunRecord>) =>
  createUpdateRunFixture({ phase: "finished", status: "succeeded", ...patch });
const past = (patch: Partial<UpdateRunRecord>) =>
  describePastUpdate(timeUpdateRun(finished(patch)));

describe("history read", () => {
  it("follows the live run without reading again until it settles", async () => {
    const request = vi.fn<GatewayRequestHandler>(async () => ({ runs: [] }));
    let run = createUpdateRunFixture();
    const { history, update } = mountHistory(createTestGatewayClient(request), run);
    const first = () => {
      const read = history();
      return read.kind === "ready" ? read.runs[0]?.run : undefined;
    };
    await waitForSettled(() => expect(first()).toBe(run));
    for (let step = 1; step <= 20; step += 1) {
      run = { ...run, updatedAtMs: run.updatedAtMs + 1 };
      update({ latestRun: run });
    }
    expect(first()).toBe(run);
    expect(request).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith("update.runs.list", { limit: 25 });
    update({ latestRun: { ...run, phase: "finished", status: "succeeded" } });
    await waitForSettled(() => expect(request).toHaveBeenCalledTimes(2));
    expect(first()?.status).toBe("succeeded");
    update({ full: true });
    await waitForSettled(() =>
      expect(request).toHaveBeenLastCalledWith("update.runs.list", { limit: 100 }),
    );
  });

  it("keeps only the history of the current client and run", async () => {
    const pending = () => Promise.withResolvers<{ runs: UpdateRunRecord[] }>();
    const previousClient = pending();
    const previousRun = pending();
    const current = pending();
    const first = vi.fn<GatewayRequestHandler>(() => previousClient.promise);
    const next = vi
      .fn<GatewayRequestHandler>(() => current.promise)
      .mockReturnValueOnce(previousRun.promise);
    const { ids, update } = mountHistory(createTestGatewayClient(first), createUpdateRunFixture());
    update({ client: createTestGatewayClient(next) });
    update({ latestRun: createUpdateRunFixture({ runId: "second" }) });
    expect(first).toHaveBeenCalledOnce();
    expect(next).toHaveBeenCalledTimes(2);
    current.resolve({ runs: [createUpdateRunFixture({ runId: "fresh" })] });
    await waitForSettled(() => expect(ids()).toEqual(["second", "fresh"]));
    previousRun.resolve({ runs: [createUpdateRunFixture({ runId: "old-run" })] });
    previousClient.resolve({ runs: [createUpdateRunFixture({ runId: "old-client" })] });
    await Promise.all([previousRun.promise, previousClient.promise]);
    flush();
    expect(ids()).toEqual(["second", "fresh"]);
    update({ client: null });
    expect(ids()).toBe("unavailable");
    expect(next).toHaveBeenCalledTimes(2);
  });

  it("reads again after a failure", async () => {
    const request = vi
      .fn<GatewayRequestHandler>(async () => ({ runs: [] }))
      .mockRejectedValueOnce(new Error("Request failed"));
    const { history, ids } = mountHistory(createTestGatewayClient(request), null);
    expect(ids()).toBe("loading");
    await waitForSettled(() => expect(ids()).toBe("error"));
    const failure = history();
    if (failure.kind === "error") {
      failure.retry();
    }
    expect(ids()).toBe("loading");
    await waitForSettled(() => expect(ids()).toEqual([]));
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("past updates", () => {
  const [oldSha, newSha] = ["a".repeat(40), "b".repeat(40)];

  it.each([false, true])(
    "lists a same-version Git update and folds only unchanged runs (full: %s)",
    (full) => {
      const git = (runId: string, createdAtMs: number, sha: string, buildId: string) =>
        finished({
          runId,
          createdAtMs,
          target: { kind: "git", sha },
          before: { version: "2026.8.1", sha: oldSha, buildId: "build-old" },
          after: { version: "2026.8.1", buildId },
        });
      const failed = { status: "failed", reason: "build-failed" } as const;
      const view = describePastUpdates(
        [
          git("git-change", 50, newSha, "build-new"),
          finished({ runId: "failed-1", createdAtMs: 40, ...failed }),
          finished({ runId: "failed-2", createdAtMs: 30, ...failed }),
          git("no-op", 20, oldSha, "build-rebuilt"),
          finished({
            runId: "already-current",
            createdAtMs: 10,
            status: "skipped",
            reason: "already-current",
          }),
        ].map(timeUpdateRun),
        { full },
      );
      const updates = view.groups.flatMap((group) => group.updates);
      expect(updates.map(({ runId }) => runId)).toEqual(["git-change", "failed-1", "failed-2"]);
      expect(updates[0]?.title).toBe("Updated to 2026.8.1 (bbbbbbb)");
      expect(updates[0]?.meta[0]).toBe("from aaaaaaa");
      expect(view.quiet?.title).toBe("2 checks with no new version");
      expect(view.showAll).toBe(!full);
      expect(view.groups[0]?.month === null).toBe(!full);
    },
  );

  it("groups the full history by month, and shows only three updates outside it", () => {
    const month = (index: number) => Date.UTC(2026, index, 15);
    const runs = [6, 6, 5, 4].map((index, position) =>
      timeUpdateRun(finished({ runId: `run-${position}`, createdAtMs: month(index), after: {} })),
    );
    const groups = (full: boolean) =>
      describePastUpdates(runs, { full }).groups.map(({ month: label, updates }) => [
        label,
        updates.length,
      ]);
    expect(groups(true)).toEqual([
      ["July 2026", 2],
      ["June 2026", 1],
      ["May 2026", 1],
    ]);
    expect(groups(false)).toEqual([[null, 3]]);
    expect(
      describePastUpdates(runs, { full: false, excludeRunId: "run-0" }).groups[0]?.updates[0]
        ?.runId,
    ).toBe("run-1");
    expect(describePastUpdates([], { full: true })).toMatchObject({ empty: true, showAll: false });
  });

  it("keeps cleanup warnings and command output separate from a failure", () => {
    const raw = "npm warn old package";
    const view = past({
      status: "failed",
      reason: "update-failed",
      origin: { nextAction: raw },
      steps: [
        { step: "staging", status: "failed", failureFacts: [{ check: "npm", code: "ENOSPC" }] },
        { step: "warning:cleanup", status: "completed", detail: "Temporary files remain." },
      ],
    });
    expect(view).toMatchObject({ tone: "danger", icon: "x" });
    expect(view.body).toContain("disk");
    expect(view.body).not.toMatch(/npm warn|ENOSPC|Temporary files/u);
    expect(view.warnings.map(({ message }) => message).join()).toContain("Temporary files remain.");
    expect(view.details.output?.text).toContain(raw);
    expect(view.details.output?.text).toContain("ENOSPC");
  });

  it("explains a shared installation blocker", () => {
    const view = past({
      status: "failed",
      reason: "runtime-artifact-publication",
      origin: { nextAction: "Run openclaw triage to diagnose and repair the failed update." },
      steps: [
        {
          step: "runtime-artifact-publication",
          status: "failed",
          detail: "Exit code: 1; Cannot replace [redacted-path]; update-failed",
          failureFacts: [
            'Gateway "rescue" still uses this installation.',
            "Stop that Gateway, retry the update, then start it again.",
          ].map((message) => ({
            check: "shared-install-gateway",
            code: "runtime-artifact-publication",
            message,
          })),
        },
      ],
    });
    expect(view.body).toContain('Gateway "rescue" still uses this installation');
    expect(view.body).toMatch(/Stop that Gateway.*retry the update.*start it/u);
    expect(view.body).not.toMatch(/runtime-artifact-publication|openclaw triage/u);
    expect(view.details.output?.text).toContain("Cannot replace [redacted-path]");
  });

  it("keeps a previous plugin retry in the recorded output when the restart also failed", () => {
    const message = "Retry plugin maintenance separately.";
    const view = past({
      status: "failed",
      reason: "post-update-failed",
      steps: [
        {
          step: "plugins",
          status: "failed",
          failureFacts: [{ check: "plugins", code: "plugin-maintenance-retry", message }],
        },
        { step: "restarting", status: "failed" },
      ],
    });
    const warnings = view.warnings.map((warning) => warning.message).join();
    expect(warnings).toContain("Plugin maintenance also failed.");
    expect(warnings).not.toContain(message);
    expect(view.details.output?.text).toContain(message);
  });

  it("keeps the full warning available on a successful update", () => {
    const detail = "openclaw: SECURITY WARNING: Node.js 26.12.1 …\nOther diagnostic";
    const view = past({ steps: [{ step: "warning:startup", status: "completed", detail }] });
    expect(view.warnings[0]?.title).toContain("Node.js security warning");
    expect(view.details.output).toMatchObject({ label: "Update output" });
    expect(view.details.output?.text).toContain(detail);
  });

  it.each(["succeeded", "skipped"] as const)(
    "leads a follow-up with its retry once when the core update %s",
    (status) => {
      const retry = "Run `openclaw plugins update enterpret linear` to review and approve.";
      const view = past({
        status,
        reason: status === "skipped" ? "already-current" : null,
        after: { version: "2026.9.2" },
        steps: [
          { step: "requested", status: "completed" },
          {
            step: "plugins",
            status: "failed",
            failureFacts: [{ check: "plugins", code: "plugin-maintenance-retry", message: retry }],
          },
        ],
      });
      expect(view).toMatchObject({ tone: "warn", icon: "alertTriangle", body: retry });
      expect(view.details.output?.text ?? "").not.toContain(retry);
      if (status === "succeeded") {
        expect(view.title).toBe("Updated to 2026.9.2, but some plugins need attention");
      }
    },
  );

  it("tells how long an update usually takes only from several of them", () => {
    const run = (totalMs: number) => ({
      ...timeUpdateRun(finished({ after: {} })),
      totalMs,
      downtimeMs: totalMs / 10,
    });
    expect(typicalUpdate([run(100_000)])).toBeNull();
    expect(typicalUpdate([run(100_000), run(200_000)])).toEqual({
      totalMs: 180_000,
      downtimeMs: 15_000,
    });
    expect(typicalUpdate([run(50_000), run(40_000), run(10_000)])?.totalMs).toBe(40_000);
  });
});

describe("steps", () => {
  it("marks the step that failed and the ones that did not run", () => {
    const steps = updateSteps(
      finished({
        status: "rolled-back",
        steps: [
          { step: "requested", status: "completed", startedAtMs: 0, endedAtMs: 1_000 },
          { step: "staging", status: "completed", startedAtMs: 1_000, endedAtMs: 20_000 },
          { step: "validating", status: "failed", startedAtMs: 20_000, endedAtMs: 26_000 },
        ],
      }),
    );
    expect(steps.map(({ step, status }) => [step, status])).toEqual([
      ["prepare", "done"],
      ["check", "failed"],
      ["restart", "todo"],
      ["verify", "todo"],
    ]);
    expect(steps[2]?.detail).toBe("Didn’t run");
  });
});

describe("debug report", () => {
  it("shows the report until it is closed, and retries a failed read", async () => {
    const request = vi
      .fn<GatewayRequestHandler>(async () => ({ debugReport: "synthetic report" }))
      .mockRejectedValueOnce(new Error("Report unavailable"));
    const report = createDebugReport(
      signal({ client: createTestGatewayClient(request), runId: "run-1" }),
    );
    expect(report.view()).toEqual({ kind: "closed" });
    const failed = report.open();
    expect(report.view()).toEqual({ kind: "preparing" });
    await failed;
    expect(report.view()).toEqual({ kind: "failed", message: "Report unavailable" });
    await report.open();
    expect(report.view()).toEqual({ kind: "open", text: "synthetic report", status: "" });
    expect(request).toHaveBeenLastCalledWith("update.runs.get", {
      runId: "run-1",
      debugReport: true,
    });
    await report.copy();
    expect(report.view()).toMatchObject({ kind: "open", status: expect.stringMatching(/./u) });
    report.close();
    expect(report.view()).toEqual({ kind: "closed" });
  });

  it("drops a report that belongs to another run or was closed meanwhile", async () => {
    const first = Promise.withResolvers<{ debugReport: string }>();
    const source = signal({ client: createTestGatewayClient(() => first.promise), runId: "run-1" });
    const report = createDebugReport(source);
    const pending = report.open();
    source.update((current) => ({ ...current, runId: "run-2" }));
    expect(report.view()).toEqual({ kind: "closed" });
    first.resolve({ debugReport: "of run 1" });
    await pending;
    expect(report.view()).toEqual({ kind: "closed" });
  });
});
