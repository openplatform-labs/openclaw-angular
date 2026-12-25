import { TestBed } from "@angular/core/testing";
import type { UpdateRunRecord as Run } from "@openclaw-src/infra/update-run-record.ts";
import { formatNodeSecurityWarning } from "@ui/../../node-version.mjs";
import { useMockCleanup } from "@ui/test-helpers/mock-cleanup.ts";
import { createUpdateRunFixture as run } from "@ui/test-helpers/update-run.ts";
import { expect, it, vi } from "vitest";
import { UpdateRunView } from "./update-run-view.component";

/*
 * The tests of ui/src/components/update-run-view.test.ts that render the view. The others test
 * projectUpdateRun(), which this app imports unchanged.
 */

type Step = Run["steps"][number];
function makeStep(step: string, status: Step["status"] = "completed", detail?: string): Step {
  return { step, status, detail };
}

function mount(initial: Partial<Run>) {
  const fixture = TestBed.createComponent(UpdateRunView);
  document.body.append(fixture.nativeElement);
  let record = run(initial);
  const flush = () => fixture.detectChanges();
  const setRecord = (next: Run | ((current: Run) => Run)) => {
    record = typeof next === "function" ? next(record) : next;
    fixture.componentRef.setInput("run", record);
    flush();
  };
  const setter = (name: string) => (value: boolean) => {
    fixture.componentRef.setInput(name, value);
    flush();
  };
  fixture.componentRef.setInput("connected", true);
  fixture.componentRef.setInput("live", true);
  setRecord(record);
  const element: HTMLElement = fixture.nativeElement;
  const find = (css: string) => element.querySelector<HTMLElement>(css);
  const text = (selector: string) => find(selector)?.textContent;
  return {
    element,
    find,
    text,
    flush,
    output: () => text(".update-run-view__details"),
    summary: () => text(".update-run-view__diagnostics summary"),
    update: (patch: Partial<Run>) => setRecord(run(patch)),
    setRecord,
    setConnected: setter("connected"),
    setRestartScheduled: setter("restartScheduled"),
    setLive: setter("live"),
  };
}

useMockCleanup({ realTimers: true });

it("shows recorded serving health without treating absent checks as failures after rollback", () => {
  const startup = "[gateway] startup phase: before-listen";
  const { element, find, output } = mount({
    status: "failed",
    phase: "finished",
    verification: {
      serviceRunning: true,
      runningVersion: "2026.9.1",
      rollbackOutcome: { status: "succeeded", reason: "startup timed out" },
    },
    steps: [makeStep("diagnostic:startup", "completed", startup)],
  });
  expect(find('[data-oracle="service"]')?.getAttribute("data-state")).toBe("pass");
  expect(element.querySelectorAll("[data-oracle]")).toHaveLength(1);
  const diagnostics = find(".update-run-view__diagnostics") as HTMLDetailsElement;
  expect(diagnostics.open).toBe(false);
  diagnostics.querySelector("summary")!.click();
  expect(diagnostics.open).toBe(true);
  expect(output()).toContain(startup);
  expect(output()).toContain("startup timed out");
  expect(element.querySelectorAll('[data-step="diagnostic:startup"]')).toHaveLength(0);
});

it("separates restart failure, verified recovery and advisories without losing startup output", () => {
  const warning = `openclaw: SECURITY WARNING: ${formatNodeSecurityWarning("26.12.1")}`;
  const stderrTail = [warning, "startup trace\n".repeat(350), "Unable to open database"].join("\n");
  const attempt = run({
    status: "failed",
    phase: "finished",
    reason: "new build failed to start",
    verification: {
      serviceRunning: true,
      booted: true,
      coreReady: true,
      runningVersion: "2026.9.1",
      rollbackOutcome: { status: "succeeded", reason: "new build failed to start" },
    },
    steps: [
      makeStep("validating"),
      {
        ...makeStep("restarting", "failed"),
        failureFacts: [{ check: "update", code: "update-failed" }],
      },
      { ...makeStep("diagnostic:startup", "completed", warning), stderrTail },
      makeStep("warning:plugins", "completed", "Plugin update deferred"),
    ],
  });
  const { find, update, output } = mount(attempt);
  const report = find('[aria-label="Update report"]')!;
  expect(report.querySelector("h4")?.textContent).toContain("Gateway restart failed");
  expect(report.textContent).toContain("2026.9.1 was running after rollback");
  expect(report.textContent).not.toMatch(/Failing check|CVE-|startup trace/);
  const advisories = report.querySelectorAll("aside");
  expect(advisories[0]?.textContent).toContain("Node.js 26.12.1");
  expect(advisories[0]?.textContent).toContain("26.15.1");
  expect(advisories[1]?.textContent).toContain("Plugin update deferred");
  expect(output()).toContain("Failing check update (update-failed)");
  expect(output()).toContain(stderrTail);

  update({
    ...attempt,
    steps: [
      makeStep("validating"),
      {
        ...makeStep("restarting", "failed"),
        failureFacts: [{ check: "node-runtime", code: "node-runtime-preflight" }],
      },
      makeStep("diagnostic:startup", "completed", warning),
    ],
  });
  expect(report.textContent).toContain("Node.js security warning");
  expect(report.textContent).not.toContain("didn’t block");
  expect(output()).toContain("node-runtime-preflight");

  update({
    ...attempt,
    verification: { ...attempt.verification, serviceRunning: false },
    steps: [
      makeStep("restarting", "failed"),
      makeStep("diagnostic:startup", "completed", "Plugin: " + warning),
    ],
  });
  expect(report.textContent).not.toMatch(/still running|Node.js security warning/);
  expect(output()).toContain("Plugin: " + warning);
});

it("keeps machine Doctor receipts out of user-facing steps, details, and reports", () => {
  const receipt = JSON.stringify({
    exitCode: 1,
    termination: "exit",
    counts: { error: 0, warning: 1, info: 11 },
  });
  const step = "finalize:doctor-lint:post-activation doctor inspections";
  const attempt: Partial<Run> = {
    status: "succeeded",
    phase: "finished",
    verification: {
      runningVersion: "2026.9.2",
      serviceRunning: true,
      versionMatch: true,
      coreReady: true,
    },
    steps: [
      makeStep("post-activation doctor inspections", "completed", "Doctor checks completed."),
      makeStep(step, "completed", receipt),
    ],
  };
  const { element, output } = mount(attempt);
  expect(element.querySelector(`[data-step="${step}"]`)).toBeNull();
  expect(output()).toBe("Doctor checks completed.");
  expect(element.textContent).not.toContain(receipt);
  expect(element.querySelectorAll("[data-oracle]")).toHaveLength(2);
  expect(element.querySelectorAll('[data-oracle][data-state="warn"]')).toHaveLength(0);
});

it("keeps activation notice delivery receipts out of progress details", () => {
  const receipt = "delivery-target-missing";
  const { element, text, output, summary } = mount({
    status: "running",
    phase: "activating",
    steps: [
      makeStep("activating", "in_progress"),
      makeStep("notice:activating", "skipped", receipt),
    ],
  });
  expect(text("h3")).toContain("OpenClaw update in progress: activating.");
  expect(summary()).not.toContain("Notice");
  expect(element.querySelector('[title="notice:activating"]')).toBeNull();
  expect(element.textContent).not.toContain(receipt);
  expect(output()).toBe("No step details recorded yet.");
  expect(element.querySelector('[data-step="activating"]')?.getAttribute("data-status")).toBe(
    "in_progress",
  );
  expect(element.querySelector('[aria-label="Update report"]')).toBeNull();
});

it("presents diagnostic receipts as readable details without inventing installation steps", () => {
  const staged = "Revision verified.";
  const backup = "Backup needs 18 GiB.";
  const temporary = "Using the temporary disk.";
  const { element, text, output, summary, setRecord } = mount({
    steps: [
      makeStep("staging", "completed", staged),
      makeStep("snapshot-space-preflight"),
      makeStep("diagnostic:snapshot-space-preflight:8", "completed", backup),
      makeStep("warning:snapshot-space-preflight:2", "completed", temporary),
    ],
  });
  expect(element.querySelectorAll(".update-run-view__step-scroll li")).toHaveLength(2);
  expect(element.textContent).not.toContain("diagnostic:snapshot-space-preflight:8");
  expect(summary()).toContain("Checking space for the recovery backup");
  expect(output()).toContain(backup);
  expect(output()).toContain(temporary);
  expect(text('[data-step="warning:snapshot-space-preflight:2"]')).toContain("Warning:");
  setRecord((record) =>
    run({
      steps: [
        ...record.steps,
        makeStep("updater-runtime-retention", "in_progress"),
        makeStep("validating", "in_progress", "Checking the update."),
      ],
    }),
  );
  expect(output()).not.toContain(backup);
  expect(summary()).toContain("Preparing the updater");
  expect(output()).toContain(
    "Keeping a copy of the current updater so it can finish safely while OpenClaw is replaced.",
  );
  for (const [step, details] of [
    ["snapshot-space-preflight", [backup, temporary]],
    ["warning:snapshot-space-preflight:2", [temporary]],
    ["staging", [staged]],
  ] as const) {
    const previousStep = element.querySelector<HTMLDetailsElement>(
      `[data-step="${step}"] details`,
    )!;
    expect(previousStep).not.toBeNull();
    previousStep.querySelector("summary")!.click();
    expect(previousStep.open).toBe(true);
    for (const detail of details) {
      expect(output()).not.toContain(detail);
      expect(previousStep.querySelector("pre")?.textContent).toContain(detail);
    }
    previousStep.querySelector("summary")!.click();
    expect(previousStep.open).toBe(false);
  }
  const lines = Array.from({ length: 100 }, (_, i) => `line ${i}`);
  setRecord((record) =>
    run({
      steps: [...record.steps, makeStep("install", "in_progress", lines.join("\n"))],
    }),
  );
  expect(summary()).toContain("Installing");
  expect(output()).toBe(lines.slice(-80).join("\n"));
});

it("follows run output on opening and updates, preserving scrollback until a new run", async () => {
  const warnings = vi.spyOn(console, "warn");
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  const record = run({ steps: [makeStep("build", "in_progress")] });
  const { element, find, setRecord } = mount(record);
  const disclosure = element.querySelector<HTMLDetailsElement>(".update-run-view__step-list")!;
  const list = find(".update-run-view__step-scroll")!;
  const streams = [list, find(".update-run-view__details")!];
  expect(streams[1]!.textContent).toBe("Still running. This step has not recorded any output.");
  const scrollTo = (expected: number, next: number) => {
    for (const stream of streams) {
      expect(stream.scrollTop).toBe(expected);
      stream.scrollTop = next;
      stream.dispatchEvent(new Event("scroll"));
    }
  };
  const update = async (patch: Partial<Run>) => {
    setRecord({ ...record, ...patch });
    await vi.runOnlyPendingTimersAsync();
  };
  for (const stream of streams) {
    Object.defineProperties(stream, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { value: 160 },
    });
  }
  const opened = new Promise<void>((resolve) => {
    disclosure.addEventListener("toggle", () => resolve(), { once: true });
  });
  disclosure.open = true;
  await opened;
  await vi.runOnlyPendingTimersAsync();
  scrollTo(1000, 0);
  await update({ updatedAtMs: record.updatedAtMs + 1 });
  scrollTo(0, 840);
  for (const stream of streams) {
    Object.defineProperty(stream, "scrollHeight", { value: 1200 });
  }
  await update({ updatedAtMs: record.updatedAtMs + 2 });
  scrollTo(1200, 0);
  await update({ runId: "next-update-run" });
  expect(streams.map((stream) => stream.scrollTop)).toEqual([1200, 1200]);
  expect(find(".update-run-view__step-scroll")).toBe(list);
  expect(find(".update-run-view__details")).toBe(streams[1]);
  expect(
    warnings.mock.calls.filter(([message]) => String(message).includes("STRICT_READ_UNTRACKED")),
  ).toEqual([]);
});

it.each([
  [{}, "warn"],
  [{ runningVersion: "new", runningBuildId: "new" }, "warn"],
  [{ runningVersion: "old" }, "fail"],
  [{ runningVersion: "new", runningBuildId: "old" }, "fail"],
] as const)("reports %j as %s in the identity badge", (observed, state) => {
  const { find, text } = mount({
    status: "failed",
    phase: "finished",
    reason: "restart-revision-unavailable",
    after: { version: "new", buildId: "new" },
    verification: { versionMatch: false, ...observed },
  });
  expect(find('[data-oracle="version"]')?.getAttribute("data-state")).toBe(state);
  expect(text('[aria-label="Update report"]')).toContain("Check the service install root");
  expect(text(".update-run-view__details")).toContain("restart-revision-unavailable");
});

it("names a silent Git build and shows how long it has been running", () => {
  vi.useFakeTimers({ now: 1_000_000 });
  const startedAtMs = 1_000_000 - 331_500;
  const { element, output, summary, flush, setConnected, setLive } = mount({
    target: { kind: "git", sha: "target" },
    steps: [
      makeStep("requested"),
      { step: "staging", status: "in_progress", startedAtMs: startedAtMs - 45_000 },
      makeStep("prepare:worktree"),
      makeStep("prepare:install"),
      { step: "prepare:build", status: "in_progress", startedAtMs },
    ],
  });
  vi.advanceTimersByTime(1000);
  flush();
  expect(summary()).toContain("Building OpenClaw");
  expect(output()).toBe("Running for 5m 32s. This step has not recorded any output.");
  expect(element.querySelector('[data-step="prepare:build"]')?.getAttribute("aria-label")).toBe(
    "Building OpenClaw: In progress",
  );
  expect(element.querySelector('[data-step="prepare:build"]')?.textContent).toContain(
    "In progress · 5m 32s",
  );
  expect(element.querySelector('[data-step="prepare:worktree"]')?.textContent).toContain(
    "Checking out the selected revision",
  );
  expect(element.querySelector('[data-step="staging"]')?.textContent).toContain(
    "In progress · 6m 17s",
  );

  setConnected(false);
  setLive(false);
  vi.advanceTimersByTime(30_000);
  flush();
  const retained = () => {
    expect(output()).toBe("No step details recorded yet.");
    expect(element.querySelector('[data-step="prepare:build"]')?.textContent).not.toContain("·");
    expect(element.querySelector('[data-step="staging"]')?.textContent).not.toContain("·");
  };
  retained();
  setConnected(true);
  vi.advanceTimersByTime(1000);
  flush();
  retained();
  setLive(true);
  expect(output()).toBe("Running for 6m 3s. This step has not recorded any output.");
  expect(element.querySelector('[data-step="prepare:build"]')?.textContent).toContain(
    "In progress · 6m 3s",
  );
});

it("says the restart is only scheduled while its owner vouches for the serving connection", () => {
  const { element, text, setConnected, setRestartScheduled } = mount({
    phase: "restarting",
    steps: [makeStep("restarting", "in_progress")],
  });
  const restartLabel = () =>
    element
      .querySelector('.update-run-view__phases [data-step="restarting"]')
      ?.getAttribute("aria-label");
  expect(text("h3")).toContain("OpenClaw update in progress: restarting");
  expect(restartLabel()).toBe("Restarting: In progress");
  setRestartScheduled(true);
  expect(text("h3")).toBe("Restart scheduled · the Gateway is still running");
  expect(restartLabel()).toBe("Waiting to restart: In progress");
  setConnected(false);
  setRestartScheduled(false);
  expect(text("h3")).toBe("Gateway restarting…");
  expect(restartLabel()).toBe("Restarting: In progress");
});

it("keeps the view mounted across a restart and replaces progress with a visible success report", () => {
  const { element, text, update, setConnected } = mount({ phase: "restarting" });
  const container = element.querySelector(".update-run-view");
  setConnected(false);
  expect(text("h3")).toBe("Gateway restarting…");
  expect(element.querySelector('[aria-label="Update report"]')).toBeNull();
  setConnected(true);
  update({
    phase: "verifying",
    verification: { serviceRunning: true, versionMatch: true },
  });
  expect(element.querySelector(".update-run-view")).toBe(container);
  expect(text("h3")).toContain("OpenClaw");
  update({
    phase: "finished",
    status: "succeeded",
    finishedAtMs: 30,
    after: { version: "2026.9.2" },
    verification: {
      serviceRunning: true,
      versionMatch: true,
      channelsReady: true,
      pluginErrors: [],
    },
    steps: [makeStep("staging"), makeStep("verifying")],
  });
  const report = element.querySelector('[aria-label="Update report"]');
  expect(report?.textContent).toContain("✅ OpenClaw updated to 2026.9.2.");
  expect(element.querySelectorAll('[data-state="pass"]')).toHaveLength(4);
  expect(element.querySelector('[data-step="repairing"]')).toBeNull();
});

it("shows plugin failure and the recorded recovery without failing the core update", () => {
  const nextAction = "openclaw plugins install example-plugin";
  const { element, text, output } = mount({
    phase: "finished",
    status: "succeeded",
    after: { version: "2026.9.2" },
    origin: { nextAction },
    steps: [makeStep("plugin updates", "failed", "Plugin download failed.")],
  });
  expect(text('[aria-label="Update report"]')).toContain("⚠️ OpenClaw updated to 2026.9.2.");
  expect(text('[aria-label="Update report"]')).toContain("A follow-up step failed");
  expect(output()).toContain(nextAction);
  expect(output()).toContain("Plugin download failed.");
  expect(element.querySelector('[data-step="plugin updates"]')?.getAttribute("data-status")).toBe(
    "failed",
  );
});

it("preserves early failure phases and renders diagnostic markup as text", () => {
  const failure = '<img src=x onerror="alert(1)"> compilation failed';
  const { element, find, text, output } = mount({
    status: "failed",
    phase: "finished",
    reason: "build-failed",
    steps: [
      makeStep("requested"),
      makeStep("notice:ack"),
      makeStep("staging"),
      makeStep("validating", "failed"),
      makeStep("build", "failed", failure),
    ],
  });
  expect(text('[aria-label="Update report"]')).toContain("Couldn’t build the update");
  expect(output()).toContain(failure);
  const phaseStates = Object.fromEntries(
    [...element.querySelectorAll(".update-run-view__phases [data-status]")].map((phase) => [
      phase.getAttribute("data-step"),
      phase.getAttribute("data-status"),
    ]),
  );
  expect(phaseStates).toMatchObject({
    staging: "completed",
    validating: "failed",
    activating: "skipped",
    finished: "failed",
  });
  expect(element.querySelectorAll(".update-run-view__step-scroll li")).toHaveLength(1);
  expect(element.querySelectorAll("[data-oracle]")).toHaveLength(0);
  expect(find("img")).toBeNull();
  expect(find('[data-step="build"]')).toMatchObject({ ariaLabel: "Building OpenClaw: Failed" });
});

it("keeps installer output in Step details even when cleanup warns last", () => {
  const raw = "npm warn deprecated dependency";
  const { find, output } = mount({
    phase: "finished",
    status: "failed",
    reason: "global-install-failed",
    origin: { nextAction: raw },
    steps: [
      makeStep("staging", "failed"),
      {
        ...makeStep("install", "failed", "Install exited"),
        stderrTail: raw,
        failureFacts: [
          {
            check: "install",
            code: "install-failed",
            npmErrorCode: "ENOSPC",
            packageSpec: "example@1",
          },
        ],
      },
      makeStep("warning:cleanup", "completed", "Temporary files remain."),
    ],
  });
  const report = find('[aria-label="Update report"]')!;
  expect(report.textContent).toContain("disk");
  expect(report.textContent).toContain("Free up space");
  expect(report.textContent).not.toMatch(/npm warn|ENOSPC|Install exited|global-install-failed/);
  expect(report.querySelector("aside")?.textContent).toContain("Temporary files remain.");
  expect(output()).toContain(raw);
  expect(output()).toContain("Install exited");
  expect(output()).toContain("ENOSPC");
  expect(output()).toContain("example@1");
});

it("keeps unknown causes neutral and distinguishes a failed rollback from unverified recovery", () => {
  const patch = {
    status: "failed",
    phase: "finished",
    reason: "npm warn package notice",
    origin: { nextAction: "fatal: clone failed" },
    steps: [
      makeStep("activating", "failed"),
      makeStep("gateway recovery verification", "failed", "recovery trace"),
    ],
  } as const;
  const { text, output, update } = mount({
    ...patch,
    steps: [...patch.steps],
    verification: { rollbackOutcome: { status: "failed", reason: "restore trace" } },
  });
  const report = () => text('[aria-label="Update report"]');
  expect(report()).toContain("activat");
  expect(report()).toContain("couldn’t restore");
  expect(report()).not.toMatch(/npm warn|fatal:|trace|still running/);
  expect(output()).toContain("restore trace");
  expect(output()).toContain("fatal: clone failed");
  update({ ...patch, steps: [...patch.steps] });
  expect(report()).toContain("couldn’t confirm");
  expect(report()).not.toContain("couldn’t restore");
  update({
    ...patch,
    steps: [...patch.steps],
    verification: {
      rollbackOutcome: { status: "succeeded", reason: "restored" },
      serviceRunning: true,
      runningVersion: "2026.9.1",
      recovery: { serviceRestartSafe: true, service: "failed", version: "2026.9.1" },
    },
  });
  expect(report()).toContain("went back to 2026.9.1");
  expect(report()).toContain("couldn’t confirm");
  expect(report()).not.toMatch(/still running|wasn’t running/);
});
