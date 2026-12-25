import type { UpdateRunRecord } from "@openclaw-src/infra/update-run-record.ts";
import type { UpdateScheduleState } from "@ui/api/types.ts";
import { projectUpdateSentinel } from "@ui/app/update-overlay-helpers.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { waitForSettled } from "../../agents/state/testing/page-root";
import {
  historyClient,
  mountUpdates,
  type MountedUpdates,
  type UpdatesOverrides,
} from "./testing/updates-fixture";
import type { CurrentUpdate } from "./updates-view";

type WithKind<Update, Kind> = Update extends { readonly kind: infer Own }
  ? [Extract<Own, Kind>] extends [never]
    ? never
    : Update
  : never;
type Current<Kind extends CurrentUpdate["kind"]> = WithKind<CurrentUpdate, Kind>;
type Git = NonNullable<NonNullable<UpdateScheduleState["install"]>["git"]>;
type Campaign = NonNullable<UpdateScheduleState["campaign"]>;
type Overlay = NonNullable<UpdatesOverrides["update"]>;

function hasKind<Kind extends CurrentUpdate["kind"]>(
  current: CurrentUpdate | null,
  kinds: readonly Kind[],
): current is Current<Kind> {
  return kinds.some((kind) => kind === current?.kind);
}

function currentOf<Kind extends CurrentUpdate["kind"]>(
  { view }: MountedUpdates,
  ...kinds: Kind[]
): Current<Kind> {
  const current = view.current();
  if (!hasKind(current, kinds)) {
    throw new Error(`Expected ${kinds.join()}, not ${current?.kind}`);
  }
  return current;
}
const statusOf = (page: MountedUpdates) => currentOf(page, "status", "scheduled");
const failureOf = (page: MountedUpdates) => currentOf(page, "failed");

const failedRun = (patch: Partial<UpdateRunRecord> = {}) =>
  createUpdateRunFixture({ status: "failed", phase: "finished", reason: "build-failed", ...patch });

const checkFailure = {
  mode: "manual",
  tone: "warn",
  text: "Couldn’t check for updates. timeout",
} as const;

const gitUpdate = (git: Git): Overlay => ({
  updateSchedule: { channel: "dev", autoEnabled: false, install: { kind: "git", git } },
  updateAvailable: null,
});

function checkProps(status?: "behind" | "diverged"): UpdatesOverrides {
  if (!status) {
    return {
      update: {
        updateSchedule: null,
        updateAvailable: null,
        updateStatusCheckBanner: checkFailure,
      },
    };
  }
  return {
    configObject: { update: { channel: "dev", checkOnStart: false } },
    update: {
      ...gitUpdate(
        status === "diverged"
          ? { status, commitsBehind: 3, commitsAhead: 1 }
          : { status, commitsBehind: 3 },
      ),
      updateStatusCheckBanner: checkFailure,
    },
  };
}

const waitingUpdate = (campaign: Partial<Campaign>): Overlay => ({
  updateSchedule: {
    channel: "dev",
    autoEnabled: true,
    install: { kind: "git" },
    target: {
      kind: "git",
      upstreamRef: "origin/main",
      upstreamSha: "a".repeat(40),
      commitsBehind: 3,
    },
    campaign: {
      id: "campaign-1",
      state: "waiting-for-idle",
      announcedAtMs: 1_000,
      updatedAtMs: 1_000,
      forceAtMs: 762_000,
      ...campaign,
    },
  },
  updateAvailable: null,
});

const packageSchedule = (kind: "package" | "git" | "unknown" | "immutable" | "host") => ({
  channel: "stable" as const,
  autoEnabled: false,
  install: { kind },
});

describe("update status", () => {
  it("offers an available version, and an update anyway without one", () => {
    const page = mountUpdates();
    expect(statusOf(page)).toMatchObject({ title: "2026.8.2 is available", tone: "accent" });
    expect(page.button("check")).toMatchObject({ label: "Check for updates", disabled: false });
    expect(page.button("update")).toMatchObject({ label: "Update and restart", primary: true });
    page.render({ update: { updateSchedule: packageSchedule("package"), updateAvailable: null } });
    expect(statusOf(page)).toMatchObject({
      title: "Up to date",
      tone: "ok",
      icon: "check",
      notes: ["2026.8.1 is the latest Stable release."],
      offer: null,
    });
    expect(page.button("update")).toMatchObject({ label: "Update anyway", primary: false });
  });

  it.each([
    {
      name: "checking",
      props: { update: { updateStatusRefreshing: true } },
      title: "Checking for updates…",
      button: { disabled: true, title: "Checking for updates…", label: "Update and restart" },
    },
    {
      name: "updating while checking",
      props: { updateBusy: true, update: { updateStatusRefreshing: true } },
      title: "2026.8.2 is available",
      button: { disabled: true, title: "", label: "Updating…" },
    },
    {
      name: "a failed check with an update",
      props: { update: { updateStatusCheckBanner: checkFailure } },
      title: checkFailure.text,
      button: { disabled: false, title: "", label: "Update and restart" },
    },
    ...(["behind", "diverged"] as const).map((status) => ({
      name: `a failed check with a ${status} checkout`,
      props: checkProps(status),
      title: checkFailure.text,
      button: { disabled: false, title: "", label: "Update and restart" },
    })),
    {
      name: "a failed check without an update",
      props: checkProps(),
      title: checkFailure.text,
      button: {
        disabled: true,
        title: "Select Check for updates when available. The check must succeed first.",
        label: "Update anyway",
      },
    },
  ] satisfies {
    name: string;
    props: UpdatesOverrides;
    title: string;
    button: object;
  }[])("distinguishes $name", ({ props, title, button }) => {
    const page = mountUpdates(props);
    expect(statusOf(page).title).toBe(title);
    expect(page.button("update")).toMatchObject(button);
    if (props.update?.updateStatusCheckBanner) {
      expect(statusOf(page).tone).toBe("warn");
      expect(page.view.facts().check).toBeNull();
      page.button("check")?.run();
      expect(page.input.onCheckStatus).toHaveBeenCalledOnce();
    }
    page.button("update")?.run();
    expect(page.input.onUpdateNow).toHaveBeenCalledTimes(button.disabled ? 0 : 1);
  });

  it("keeps the result of a previous update visible during a check", () => {
    const pending =
      "Update installed. A Gateway restart is already in progress; status will refresh after it reconnects.";
    const page = mountUpdates({
      updateBusy: true,
      update: { updateStatusBanner: { tone: "info", text: pending } },
    });
    expect(statusOf(page).body).toEqual({ text: pending, announce: false, output: null });

    const text = "Couldn’t update OpenClaw. build failed";
    page.render({
      update: {
        updateStatusRefreshing: true,
        updateStatusBanner: { tone: "danger", text },
      },
    });
    expect(currentOf(page, "recorded")).toMatchObject({ text, title: "Checking for updates…" });
    page.render({
      update: {
        updateStatusBanner: { tone: "danger", text },
        updateStatusCheckBanner: checkFailure,
      },
    });
    expect(currentOf(page, "recorded")).toMatchObject({ text, title: checkFailure.text });
  });

  it("follows the automatic status read", async () => {
    const read = Promise.withResolvers<boolean>();
    const page = mountUpdates({ statusRead: read.promise });
    expect(statusOf(page).title).toBe("Checking for updates…");
    expect(page.button("check")).toMatchObject({ busy: true, disabled: true });
    read.reject(new Error("Synthetic status read failed"));
    await waitForSettled(() =>
      expect(statusOf(page)).toMatchObject({ title: "Synthetic status read failed", tone: "warn" }),
    );
    expect(page.button("check")).toMatchObject({ busy: false, disabled: false });
    page.render();
    expect(statusOf(page).title).toBe("2026.8.2 is available");
  });

  it.each([
    [{ status: "current" }, "Up to date"],
    [{ status: "behind", commitsBehind: 3 }, "3 new commits on main"],
    [{ status: "behind", commitsBehind: 1 }, "1 new commit on main"],
    [{ status: "ahead", commitsAhead: 2 }, "2 commits ahead of tracked upstream"],
    [{ status: "diverged", commitsAhead: 1, commitsBehind: 3 }, "Diverged · 1 ahead, 3 behind"],
    [
      { status: "unavailable", reason: "fetch-failed" },
      "Couldn’t check the update source. Try again.",
    ],
  ] satisfies [Git, string][])("names the git status %j", (git, title) => {
    const page = mountUpdates({
      configObject: { update: { channel: "dev" } },
      update: gitUpdate(git),
    });
    expect(statusOf(page).title).toBe(title);
    expect(page.view.facts().installedAs).toBe("Git checkout on main");
  });

  it("lists the announced commits only while they match the comparison", () => {
    const [current, upstream, later] = ["a", "b", "c"].map((digit) => digit.repeat(40));
    const git: Git = {
      status: "behind",
      currentSha: current,
      upstreamSha: upstream,
      repositoryUrl: "https://github.com/openclaw/openclaw",
      commitsBehind: 2,
    };
    const updateAvailable = {
      currentVersion: "2026.8.1",
      latestVersion: "2026.8.1",
      channel: "dev",
      currentSha: current,
      upstreamRef: "origin/main",
      upstreamSha: upstream,
      commitsBehind: 2,
      commits: [
        { sha: "b123456789", subject: "Add held update campaigns" },
        { sha: "a987654321", subject: "Show dev commit details" },
      ],
    };
    const page = mountUpdates({ update: { ...gitUpdate(git), updateAvailable } });
    expect(statusOf(page).title).toBe("2 new commits on main");
    expect(statusOf(page).offer).toMatchObject({
      commits: [
        { short: "b123456", subject: "Add held update campaigns" },
        { short: "a987654", subject: "Show dev commit details" },
      ],
      more: null,
      compare: { href: `https://github.com/openclaw/openclaw/compare/${current}...${upstream}` },
    });
    page.render({
      update: { ...gitUpdate({ ...git, upstreamSha: later }), updateAvailable },
    });
    expect(statusOf(page).offer).toMatchObject({
      commits: [],
      compare: { href: `https://github.com/openclaw/openclaw/compare/${current}...${later}` },
    });
  });

  it("leaves updates to the host that owns the installation", () => {
    const page = mountUpdates({
      connected: false,
      canUpdate: false,
      update: { updateSchedule: null, updateAvailable: null },
    });
    expect(page.view.facts().installedAs).toBe("n/a");
    expect(statusOf(page).title).toContain("Reconnecting to the Gateway");
    const owner = {
      schemaVersion: 1,
      owner: "macos-app",
      displayName: "OpenClaw.app",
      updateHint: "Update OpenClaw.app to update this Gateway.",
    } as const;
    page.render({
      update: {
        updateSchedule: { channel: "stable", autoEnabled: false, install: { kind: "host", owner } },
        updateAvailable: null,
      },
    });
    expect(statusOf(page)).toMatchObject({
      tone: "quiet",
      title: "Managed by OpenClaw.app",
      notes: [owner.updateHint],
      actions: [],
    });
    expect(page.view.facts()).toMatchObject({
      installedAs: "OpenClaw.app",
      automatic: null,
      showSchedule: false,
    });
    const updateSchedule = packageSchedule("host");
    page.render({ update: { updateSchedule, updateAvailable: null } });
    expect(page.view.facts().installedAs).toBe("Host-managed");
    expect(statusOf(page)).toMatchObject({
      title: "Managed by your host",
      notes: ["Update this Gateway through the app or host that runs it."],
    });
    page.render({ update: { updateSchedule, updateRun: failedRun() } });
    expect(failureOf(page).tone).toBe("danger");
    expect(page.button("retry")?.disabled).toBe(true);
  });

  it.each([
    ["unknown", "Unknown"],
    ["immutable", "Immutable release"],
  ] as const)("has no status for %s installs without an update", (kind, label) => {
    const page = mountUpdates({
      canUpdate: false,
      update: { updateSchedule: packageSchedule(kind), updateAvailable: null },
    });
    expect(page.view.facts().installedAs).toBe(label);
    expect(statusOf(page).title).toBe("Update status unavailable");
  });
});

describe("scheduled updates", () => {
  it("counts down, and permits another hold after a declined one", async () => {
    const holding = Promise.withResolvers<boolean>();
    const onHoldUpdate = vi
      .fn<() => Promise<boolean>>()
      .mockReturnValueOnce(holding.promise)
      .mockResolvedValue(true);
    const props = { update: waitingUpdate({}), onHoldUpdate };
    const page = mountUpdates(props);
    expect(statusOf(page)).toMatchObject({
      kind: "scheduled",
      icon: "clock",
      countdown: "Waiting for active work · forced update in 12:41",
    });
    page.button("hold")?.run();
    expect(page.button("hold")?.disabled).toBe(true);
    page.button("hold")?.run();
    expect(onHoldUpdate).toHaveBeenCalledOnce();
    page.render({ ...props, nowMs: 61_000 });
    expect(statusOf(page).countdown).toContain("11:41");
    expect(page.button("hold")?.disabled).toBe(true);
    holding.resolve(false);
    await waitForSettled(() => expect(page.button("hold")?.disabled).toBe(false));
    page.button("hold")?.run();
    expect(onHoldUpdate).toHaveBeenCalledTimes(2);
    await waitForSettled(() => expect(page.button("hold")?.disabled).toBe(false));
  });

  it("keeps a replacement campaign usable while a hold of the old one settles", async () => {
    const retired = Promise.withResolvers<boolean>();
    const current = Promise.withResolvers<boolean>();
    const onHoldUpdate = vi
      .fn<() => Promise<boolean>>()
      .mockReturnValueOnce(retired.promise)
      .mockReturnValueOnce(current.promise);
    const page = mountUpdates({ update: waitingUpdate({}), onHoldUpdate });
    page.button("hold")?.run();
    page.render({ update: waitingUpdate({ id: "campaign-2" }), onHoldUpdate });
    expect(page.button("hold")?.disabled).toBe(false);
    page.button("hold")?.run();
    expect(page.button("hold")?.disabled).toBe(true);
    retired.resolve(false);
    await retired.promise;
    await Promise.resolve();
    expect(page.button("hold")?.disabled).toBe(true);
    current.resolve(false);
    await waitForSettled(() => expect(page.button("hold")?.disabled).toBe(false));
  });

  it("offers no second hold while one lasts", () => {
    const update = waitingUpdate({ forceAtMs: 961_000, holdUntilMs: 61_000 });
    const page = mountUpdates({ update });
    expect(statusOf(page).countdown).toContain("Update held · resumes in 1:00");
    expect(page.button("hold")).toBeUndefined();
    page.render({ update, nowMs: 61_000 });
    expect(statusOf(page).countdown).toContain("forced update in 15:00");
    expect(page.button("hold")).toBeDefined();
    page.render({
      update: { ...waitingUpdate({ holdUntilMs: 500 }), heldUpdateCampaignId: "campaign-1" },
    });
    expect(page.button("hold")).toBeUndefined();
  });
});

describe("running updates", () => {
  it("keeps the run distinct from a failed read of it", () => {
    const page = mountUpdates({
      updateBusy: true,
      statusRead: new Promise<boolean>(() => {}),
      update: {
        updateRun: createUpdateRunFixture(),
        updateStatusBanner: { source: "read", tone: "danger", text: "update.runs.get timed out" },
      },
    });
    const current = currentOf(page, "running");
    expect(current).toMatchObject({
      tone: "accent",
      title: "Updating to 2026.9.2",
      readError: "update.runs.get timed out",
    });
    expect(current.steps[0]).toMatchObject({ step: "prepare", status: "current" });
  });

  it.each([true, false])("announces another campaign than its own: %s", (separate) => {
    const update = waitingUpdate({});
    const page = mountUpdates({
      updateBusy: true,
      update: {
        ...update,
        updateRun: separate
          ? createUpdateRunFixture({
              target: { kind: "git", sha: "b".repeat(40) },
              steps: [{ step: "build", status: "in_progress" }],
            })
          : createUpdateRunFixture({ origin: { campaignId: "campaign-1" } }),
      },
    });
    const current = currentOf(page, "running");
    expect(current.title).toBe(separate ? "Updating to bbbbbbb" : "Updating to 2026.9.2");
    expect(current.next).toBe(
      separate ? "Next: Waiting for active work · forced update in 12:41" : null,
    );
  });

  it.each<[string, { connected?: boolean; live?: boolean; restartScheduled?: boolean }, string]>([
    ["scheduled", { live: true, restartScheduled: true }, "Waiting to restart"],
    ["fresh", { live: true }, "so far"],
    ["retained", {}, "In progress"],
    ["disconnected", { connected: false }, "Gateway offline"],
  ])("describes a %s restart", (state, options, detail) => {
    const { connected = true, live = false, restartScheduled = false } = options;
    const page = mountUpdates({
      connected,
      updateBusy: true,
      update: {
        updateRun: createUpdateRunFixture({
          phase: "restarting",
          steps: [
            { step: "activating", status: "completed", startedAtMs: 100, endedAtMs: 200 },
            { step: "restarting", status: "in_progress", startedAtMs: 200 },
          ],
        }),
        updateRunLive: live,
        updateRunRestartScheduled: restartScheduled,
      },
    });
    const current = currentOf(page, "running", "restarting");
    expect(current.tone).toBe(connected ? "accent" : "warn");
    expect(current.title).toBe(
      state === "scheduled"
        ? "Restart scheduled · the Gateway is still running"
        : "Gateway is restarting",
    );
    const restart = current.steps.find(({ step }) => step === "restart");
    expect(restart?.detail).toContain(detail);
    expect(restart?.timer).toBe(state === "fresh");
  });
});

describe("failed updates", () => {
  it.each([
    { canAdmin: false, refreshing: false, title: "Admin access required." },
    { canAdmin: true, refreshing: true, title: "Checking for updates…" },
  ])("explains a disabled retry as $title", ({ canAdmin, refreshing, title }) => {
    const page = mountUpdates({
      canAdmin,
      canUpdate: canAdmin,
      update: { updateRun: failedRun(), updateStatusRefreshing: refreshing },
    });
    expect(page.button("retry")).toMatchObject({ disabled: true, title });
    page.button("retry")?.run();
    expect(page.input.onUpdateNow).not.toHaveBeenCalled();
    expect(page.view.adminNotice() === null).toBe(canAdmin);
  });

  it.each([
    ["onUpdateNow", "retry"],
    ["onReportFailure", "report"],
  ] as const)("retains the progress of %s until it completes", async (operation, name) => {
    const pending = Promise.withResolvers<void>();
    const command = vi.fn(() => pending.promise);
    const run = failedRun();
    const page = mountUpdates({
      [operation]: command,
      update: { updateRun: run, reportableUpdateFailureId: run.runId },
    });
    page.button(name)?.run();
    expect(page.button(name)?.disabled).toBe(true);
    page.button(name)?.run();
    expect(command).toHaveBeenCalledOnce();
    pending.resolve();
    await waitForSettled(() => expect(page.button(name)?.disabled).toBe(false));
  });

  it("releases commands when the page moves on or the gateway changes", async () => {
    const pending = Promise.withResolvers<void>();
    const lifetime = Promise.withResolvers<void>();
    const run = failedRun();
    const props: UpdatesOverrides = {
      onReportFailure: vi.fn(() => pending.promise),
      update: { updateRun: run, reportableUpdateFailureId: run.runId },
    };
    const page = mountUpdates({
      ...props,
      captureCommandPresentation: () => ({ retired: lifetime.promise, isCurrent: () => false }),
    });
    page.button("report")?.run();
    expect(page.button("report")).toMatchObject({ disabled: true, label: "Submitting report…" });
    lifetime.resolve();
    await waitForSettled(() => expect(page.button("report")?.disabled).toBe(false));

    page.button("report")?.run();
    page.render({ ...props, commandScope: {} });
    expect(page.button("report")?.disabled).toBe(false);
    pending.reject(new Error("Retired report preview failed"));
    await pending.promise.catch(() => undefined);
  });

  it.each([
    { status: "succeeded", reason: null, recovery: false, reconciled: false },
    { status: "failed", reason: "build-failed", recovery: true, reconciled: false },
    { status: "skipped", reason: "dirty", recovery: true, reconciled: false },
    {
      status: "skipped",
      reason: "external-supervisor-update-required",
      recovery: false,
      reconciled: false,
    },
    { status: "failed", reason: "abandoned", recovery: false, reconciled: true },
  ] as const)(
    "offers recovery from $status/$reason (reconciled: $reconciled): $recovery",
    ({ status, reason, recovery, reconciled }) => {
      const page = mountUpdates({
        update: {
          updateRun: failedRun({
            status,
            finishedAtMs: 10,
            reason,
            steps: reconciled ? [{ step: "reconcile:acknowledged", status: "completed" }] : [],
          }),
        },
      });
      expect(page.view.current()?.kind === "failed").toBe(recovery);
      if (recovery) {
        expect(failureOf(page).details.hostHint).toContain("openclaw triage");
        page.button("retry")?.run();
        expect(page.input.onUpdateNow).toHaveBeenCalledOnce();
      } else {
        expect(page.button("retry")).toBeUndefined();
      }
    },
  );

  it("offers a retry after a rollback without asking for a diagnosis first", () => {
    const run = failedRun({
      reason: "The new version did not finish starting; v2026.9.1 is still running",
      verification: {
        serviceRunning: true,
        runningVersion: "2026.9.1",
        coreReady: true,
        rollbackOutcome: { status: "succeeded", reason: "startup timed out" },
      },
    });
    const page = mountUpdates({
      gatewayVersion: "2026.9.1",
      update: { updateRun: run, reportableUpdateFailureId: run.runId },
    });
    expect(page.buttons().map(({ name, disabled }) => [name, disabled])).toEqual([
      ["retry", false],
      ["report", false],
    ]);
    expect(failureOf(page).details.hostHint).toBeNull();
  });

  it("shows the repair sequence when the installed Gateway resumed on retained state", () => {
    const run = failedRun({
      reason: "post-update-failed",
      verification: {
        rollbackOutcome: { status: "failed", reason: "not restored" },
        recovery: { serviceRestartSafe: true, service: "healthy", version: "2026.12.1" },
      },
      origin: {
        nextAction: "Keep the snapshots, then run `openclaw --profile work update repair`.",
      },
      steps: [{ step: "installed gateway recovery admission", status: "completed", exitCode: 0 }],
    });
    const failure = failureOf(
      mountUpdates({ update: { updateRun: run, diagnosableUpdateFailureId: run.runId } }),
    );
    expect(failure.summary).toMatch(/couldn’t restore.*resumed using the retained state/u);
    expect(failure.next).toMatch(
      /Keep the recovery snapshots.*[Ss]top the Gateway through its service owner.*openclaw --profile work update repair/u,
    );
  });

  it.each([
    { cause: "plugin-failed", primary: "diagnose", text: "The discord plugin didn’t load" },
    { cause: "network", primary: "retry", text: "OpenClaw couldn’t download the update." },
  ] as const)("leads a $cause failure with $primary", ({ cause, primary, text }) => {
    const run = failedRun({
      status: "rolled-back",
      reason: "post-update-failed",
      before: { version: "2026.8.1" },
      origin: { cause },
      verification: { rollbackOutcome: { status: "succeeded", reason: "restored" } },
      steps: [
        {
          step: "validating",
          status: "failed",
          failureFacts:
            cause === "plugin-failed"
              ? [{ check: "plugins", code: "plugin-load-failed", pluginId: "discord" }]
              : [{ check: "npm", code: "ECONNRESET" }],
        },
      ],
    });
    const page = mountUpdates({
      update: { updateRun: run, diagnosableUpdateFailureId: run.runId },
    });
    expect(failureOf(page)).toMatchObject({ icon: "rotateCcw" });
    expect(failureOf(page).summary).toContain(text);
    expect(failureOf(page).summary).toContain("OpenClaw went back to 2026.8.1.");
    expect(page.buttons()[0]).toMatchObject({ name: primary, primary: true });
    expect(page.buttons().filter((button) => button.primary)).toHaveLength(1);
    page.button("diagnose")?.run();
    expect(page.input.onDiagnoseFailure).toHaveBeenCalledWith(run.runId);
  });

  it("keeps the update action beside a failure that the Gateway moved past", () => {
    const page = mountUpdates({
      update: {
        updateRun: failedRun({
          verification: { serviceRunning: true, runningVersion: "2026.7.9" },
        }),
      },
    });
    expect(statusOf(page).title).toBe("2026.8.2 is available");
    expect(statusOf(page).body?.text).toContain("Last update run failed (build-failed)");
    expect(page.button("update")).toBeDefined();
  });

  it.each([
    ["external-supervisor-update-required", false],
    ["already-current", false],
    ["dirty", true],
  ])("keeps the recorded outcome %s, with a retry: %s", (reason, recovery) => {
    const projected = projectUpdateSentinel({
      kind: "update",
      status: "skipped",
      ts: 10,
      stats: { reason },
    });
    const page = mountUpdates({
      update: {
        updateStatusBanner: projected?.banner ?? null,
        recordedUpdateAttempt: projected?.attempt ?? null,
      },
    });
    const recorded = page.view.current()?.kind === "recorded";
    const { text, output } = recorded
      ? currentOf(page, "recorded")
      : (statusOf(page).body ?? { text: "", output: null });
    expect(output).toContain(reason);
    expect(page.button("retry") !== undefined).toBe(recovery);
    expect(text.includes("openclaw triage")).toBe(recovery);
  });

  it.each([
    ["fallback", "Review and submit the prefilled issue in your browser."],
    ["pending", "may have completed"],
  ] as const)("links a %s issue only when there is one", (status, message) => {
    const run = failedRun();
    const page = mountUpdates({
      update: {
        updateRun: run,
        reportableUpdateFailureId: run.runId,
        updateFailureReportNotice: {
          attemptId: run.runId,
          result:
            status === "fallback"
              ? {
                  status,
                  fallbackUrl: "https://github.com/openclaw/openclaw/issues/new?title=update",
                  message: "gh is not authenticated",
                }
              : { status, message: "GitHub issue submission may have completed." },
        },
      },
    });
    const { report } = failureOf(page);
    expect(`${report?.text} ${report?.message}`).toContain(message);
    expect(report?.link?.href ?? null).toEqual(
      status === "fallback" ? expect.stringContaining("issues/new") : null,
    );
  });

  it.each([true, false])("keeps read-only recovery (check allowed: %s)", (canCheckStatus) => {
    const page = mountUpdates({
      canCheckStatus,
      update: {
        updateRun: failedRun({
          status: "skipped",
          reason: "external-supervisor-update-required",
          steps: [],
        }),
        updateStatusBanner: { source: "read", tone: "danger", text: "update.runs.get timed out" },
      },
    });
    expect(currentOf(page, "read-failed").text).toBe("update.runs.get timed out");
    expect(page.buttons()).toHaveLength(1);
    expect(page.button("check")).toMatchObject({
      label: "Check status",
      disabled: !canCheckStatus,
      title: canCheckStatus ? "" : "Admin access required.",
    });
    page.button("check")?.run();
    expect(page.input.onCheckStatus).toHaveBeenCalledTimes(canCheckStatus ? 1 : 0);
  });

  it("shows a confirmation that failed to load, and retries", async () => {
    const onUpdateNow = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("Confirmation unavailable"))
      .mockResolvedValue(undefined);
    const page = mountUpdates({ onUpdateNow });
    page.button("update")?.run();
    await waitForSettled(() =>
      expect(page.view.startError()?.message).toBe("Confirmation unavailable"),
    );
    page.view.startError()?.retry();
    expect(page.view.startError()).toBeNull();
    expect(onUpdateNow).toHaveBeenCalledTimes(2);
    await waitForSettled(() => expect(page.button("update")?.disabled).toBe(false));
    expect(page.view.startError()).toBeNull();
  });
});

describe("update policy", () => {
  it("shows the running build and edits the policy", () => {
    const page = mountUpdates();
    const facts = page.view.facts();
    expect(facts).toMatchObject({
      version: "OpenClaw 2026.8.1",
      commit: { short: "0123456", sha: "0123456789abcdef0123456789abcdef01234567" },
      installedAs: "Package",
      channel: { value: "stable", disabled: false },
      checks: { checked: true },
      automatic: { checked: false, disabled: false },
      showSchedule: true,
    });
    expect(facts.channel.options.map(({ value }) => value)).toEqual(["stable", "beta", "dev"]);
    facts.channel.change("beta");
    facts.checks.change(false);
    facts.automatic?.change(true);
    expect(page.input.onChannelChange).toHaveBeenCalledWith("beta");
    expect(page.input.onUpdateChecksChange).toHaveBeenCalledWith(false);
    expect(page.input.onAutomaticUpdatesChange).toHaveBeenCalledWith(true);

    page.render({ configBusy: true });
    page.view.facts().channel.change("dev");
    page.view.facts().checks.change(false);
    page.view.facts().automatic?.change(true);
    expect(page.input.onChannelChange).not.toHaveBeenCalled();
    expect(page.input.onUpdateChecksChange).not.toHaveBeenCalled();
    expect(page.input.onAutomaticUpdatesChange).not.toHaveBeenCalled();
  });

  it("takes an extended-stable install from the Gateway and does not update it by itself", () => {
    const page = mountUpdates({
      configObject: { update: { auto: { enabled: true } } },
      update: {
        updateSchedule: {
          channel: "extended-stable",
          autoEnabled: true,
          install: { kind: "package" },
        },
        updateAvailable: null,
      },
    });
    const { channel, automatic, showSchedule } = page.view.facts();
    expect(channel.value).toBe("extended-stable");
    expect(channel.options.at(-1)?.label).toBe("Extended stable");
    expect(statusOf(page).notes).toEqual(["2026.8.1 is the latest Extended stable release."]);
    expect(automatic).toMatchObject({
      checked: false,
      disabled: true,
      description: expect.stringContaining("never installs them automatically"),
    });
    expect(showSchedule).toBe(false);
  });

  it.each([
    ["dev", "package", true],
    ["dev", "git", false],
    ["stable", "package", false],
  ] as const)("blocks automatic %s updates of %s installs: %s", (channel, kind, disabled) => {
    const { automatic } = mountUpdates({
      configObject: { update: { channel, auto: { enabled: false } } },
      update: { updateSchedule: { channel, autoEnabled: false, install: { kind } } },
    }).view.facts();
    expect(automatic?.disabled).toBe(disabled);
    if (disabled) {
      expect(automatic?.description).toBe(
        "Automatic dev updates require a source (git) install. This install is a package install — use stable or beta for automatic updates.",
      );
    }
  });

  it("schedules automatic updates only while they are on", () => {
    const page = mountUpdates();
    expect(page.view.schedule.view().disabled).toBe(true);
    page.render({
      configObject: { update: { auto: { enabled: true, schedule: "0 4 * * *" } } },
    });
    expect(page.view.schedule.view()).toMatchObject({ disabled: false, time: "04:00" });
    page.view.schedule.choose("hourly");
    expect(page.input.onAutomaticScheduleChange).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});

describe("history of updates", () => {
  const readyHistory = (page: MountedUpdates) =>
    waitForSettled(() => {
      const history = page.view.history();
      if (history.kind !== "ready") {
        throw new Error(`The history is ${history.kind}`);
      }
      return history;
    });

  it("keeps the current state and policy when the history cannot be read", async () => {
    const request = vi
      .fn(async (): Promise<unknown> => ({ runs: [] }))
      .mockRejectedValueOnce(new Error("Request failed"));
    const page = mountUpdates({ historyClient: createTestGatewayClient(request) });
    expect(page.view.history().kind).toBe("loading");
    await waitForSettled(() =>
      expect(page.view.history()).toMatchObject({
        kind: "error",
        message: "Couldn’t load recent updates. Request failed",
      }),
    );
    expect(statusOf(page).title).toBe("2026.8.2 is available");
    expect(page.view.facts().automatic).not.toBeNull();
    const failure = page.view.history();
    if (failure.kind === "error") {
      failure.retry();
    }
    expect((await readyHistory(page)).allHref).toBeNull();
  });

  it("lists the current failed run only in the full history", async () => {
    const run = failedRun({ target: { tag: "v2026.12.3-rc.7" } });
    const props = { update: { updateRun: run }, historyClient: historyClient(run) };
    const page = mountUpdates(props);
    const recent = await readyHistory(page);
    expect(recent.groups.flatMap(({ updates }) => updates)).toEqual([]);
    expect(recent.allHref).toBe("/settings/updates?tab=history");
    expect(page.view.backHref()).toBeNull();
    expect(failureOf(page).title).toContain("v2026.12.3-rc.7");

    page.render({ ...props, full: true });
    expect(page.view.current()).toBeNull();
    expect(page.view.backHref()).toBe("/settings/updates");
    const full = await readyHistory(page);
    expect(full.groups.flatMap(({ updates }) => updates.map(({ runId }) => runId))).toEqual([
      run.runId,
    ]);
    expect(full).toMatchObject({ empty: false, allHref: null });
  });

  it("explains a missing history only while disconnected", () => {
    expect(mountUpdates().view.history()).toEqual({ kind: "unavailable", message: null });
    expect(mountUpdates({ connected: false }).view.history()).toMatchObject({
      message: expect.stringContaining("Reconnecting"),
    });
  });
});
