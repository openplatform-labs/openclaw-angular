import { TestBed } from "@angular/core/testing";
import { formatDateTimeLocal } from "@ui/lib/cron/form-schedule.ts";
import { DEFAULT_CRON_FORM } from "@ui/lib/cron/editor-state.ts";
import { jobToForm } from "@ui/lib/cron/form.ts";
import { createInitialCronState, startCronEdit } from "@ui/lib/cron/index.ts";
import { formatMs } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { CronProps } from "../cron-props";
import {
  createCronGateway,
  createCronJob,
  cronClient,
  cronRun,
  operatorHello,
  scheduledJob,
} from "../state/testing/cron-fixture";
import {
  buttonOf,
  get,
  prepareJsdomForCron,
  provideCronView,
  renderCronView,
  testId,
  textOf,
} from "../testing/cron-view-fixture";

prepareJsdomForCron();

beforeEach(() => {
  provideCronView();
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the overview", () => {
  it("offers a new automation to somebody who may create one", async () => {
    const onOpenCreate = vi.fn();
    const { root, update } = await renderCronView({ onOpenCreate });
    expect(root.textContent).toContain(t("cron.list.emptyTitle"));
    get(root, testId("cron-new-task")).click();
    expect(onOpenCreate).toHaveBeenCalledOnce();
    await update({ canManage: false });
    expect(root.querySelector(testId("cron-new-task"))).toBeNull();
    await update({ canCreate: true });
    expect(root.querySelector(testId("cron-new-task"))).not.toBeNull();
  });

  it("names the page while the sidebar lists the automations", async () => {
    const { root } = await renderCronView({ jobs: [createCronJob("one")] });
    expect(root.textContent).toContain(t("tabs.cron"));
    expect(root.textContent).not.toContain(t("cron.list.emptyTitle"));
  });

  it("shows why the list is missing, and asks again", async () => {
    const onRefresh = vi.fn(async () => undefined);
    const { root } = await renderCronView({ listError: "List unavailable", onRefresh });
    expect(root.textContent).toContain("List unavailable");
    expect(root.querySelector(testId("cron-new-task"))).toBeNull();
    get(root, testId("cron-list-retry")).click();
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it("says that the scheduler is off, what failed, and what was done", async () => {
    const { root } = await renderCronView({
      status: { enabled: false, triggersEnabled: true, jobs: 0 },
      statusError: "Status unavailable",
      error: "Not saved",
      notice: "Automation removed",
    });
    expect(get(root, testId("cron-scheduler-banner")).textContent).toContain(
      t("cron.runNotStarted.stopped"),
    );
    const alerts = [...root.querySelectorAll('[role="alert"]')].map((alert) =>
      alert.textContent?.trim(),
    );
    expect(alerts).toEqual(["Status unavailable", "Not saved"]);
    expect(root.textContent).toContain("Automation removed");
  });

  it("waits for the automation of a link", async () => {
    const { fixture, root } = await renderCronView({
      unresolvedJob: true,
      error: "Automation unavailable",
      listsJobs: true,
    });
    expect(root.textContent).toContain("Automation unavailable");
    expect(root.querySelector(testId("cron-back"))).not.toBeNull();
    fixture.componentRef.setInput("props", {
      ...fixture.componentInstance.props(),
      error: null,
    });
    await fixture.whenStable();
    expect(root.querySelector("app-loading-state")).not.toBeNull();
  });
});

describe("the runs of all automations", () => {
  it("names runs while more of them load", async () => {
    const pending = await renderCronView({ activityOpen: true, runsState: "pending" });
    expect(textOf(pending.root, testId("cron-runs-loading"))).toBe("Loading runs…");
    const { root } = await renderCronView({
      activityOpen: true,
      runsHasMore: true,
      runsLoadingMore: true,
    });
    expect(buttonOf(root, "Loading runs…")?.disabled).toBe(true);
    expect(root.textContent).not.toContain("Loading automations…");
  });

  it("keeps a row and its filters when it is read again", async () => {
    const first = cronRun({ runId: "stable", runAtMs: 1, summary: "First summary" });
    const { root, update } = await renderCronView({ activityOpen: true, runs: [first] });
    const row = get(root, ".cron-run-entry");
    const trigger = get(root, '[data-filter="status"] .cron-filter-dropdown__trigger');
    expect(row.textContent).toContain("First summary");
    await update({ runs: [{ ...first, summary: "Updated summary" }], runsStatuses: ["ok"] });
    expect(root.querySelector(".cron-run-entry")).toBe(row);
    expect(textOf(root, ".cron-run-entry__body")).toBe("Updated summary");
    expect(root.querySelector('[data-filter="status"] .cron-filter-dropdown__trigger')).toBe(
      trigger,
    );
    expect(trigger.textContent).toContain("Completed");
    expect(root.textContent).not.toContain("View transcript");
  });
});

describe("a saved automation", () => {
  const detail = (props: Partial<CronProps>) => renderCronView({ detailTab: "history", ...props });

  it.each([
    { displayName: "Morning health report", expected: "Morning health report", enabled: true },
    { displayName: undefined, expected: "cron:ops:weekday-health", enabled: false },
  ])("is called $expected, with one name to edit", async ({ displayName, expected, enabled }) => {
    const onRun = vi.fn();
    const job = createCronJob("display-name-job", {
      name: "cron:ops:weekday-health",
      configRevision: "fixture-config-revision",
      enabled,
      ...(displayName === undefined ? {} : { displayName }),
    });
    const state = createInitialCronState();
    startCronEdit(state, job);
    const props = {
      editingJob: state.cronEditingJob,
      form: { ...state.cronForm, name: "Unsaved stable name" },
      gateway: createCronGateway(cronClient(async () => ({}))).gateway,
      onRun,
    };
    const editor = await renderCronView(props);
    expect(textOf(editor.root, ".cron-detail-title")).toBe("Edit automation");
    expect(get<HTMLTextAreaElement>(editor.root, "#cron-name").value).toBe("Unsaved stable name");
    const { root } = await detail(props);
    expect(textOf(root, ".cron-detail-title")).toBe(expected);
    get(root, testId("cron-run-now")).click();
    expect(onRun).toHaveBeenCalledExactlyOnceWith(job);
  });

  it("shows its saved description and whose permissions a script copy has", async () => {
    const { root } = await detail({
      editingJob: createCronJob("described-job", {
        description: "  Summarize overnight deployment activity  ",
        enabled: false,
        payload: { kind: "script", script: "return {};" },
        payloadSource: { kind: "scriptCopy", runAsProfileId: "alex" },
      }),
      ownerOptions: [{ value: "alex", label: "Alex" }],
      form: { ...DEFAULT_CRON_FORM, description: "Unsaved description edit" },
    });
    expect(textOf(root, testId("cron-detail-description"))).toBe(
      "Summarize overnight deployment activity",
    );
    expect(textOf(root, ".cron-prompt__note")).toContain("Alex’s permissions");
    expect(root.querySelector(testId("cron-run-now"))).toBeNull();
    expect(root.textContent).toContain(t("cron.runs.turnOnCopy"));
  });

  it("escapes its description", async () => {
    const description = '<img src="x" onerror="alert(1)"> & <script>alert(1)</script>';
    const { root } = await detail({
      editingJob: createCronJob("escaped", { description, displayName: description }),
    });
    expect(textOf(root, ".cron-detail-title")).toBe(description);
    expect(textOf(root, testId("cron-detail-description"))).toBe(description);
    expect(
      root.querySelectorAll(".cron-detail-header img, .cron-detail-header script"),
    ).toHaveLength(0);
  });

  it("sums up when, with what and for whom it runs, and opens its settings", async () => {
    const onOpenJobSettings = vi.fn();
    const job = scheduledJob("digest", {
      payload: { kind: "agentTurn", message: "Write it", model: "openai/gpt" },
      delivery: { mode: "announce" },
    });
    const { root, update } = await detail({ editingJob: job, onOpenJobSettings });
    expect(textOf(root, ".cron-prompt__saved-text")).toBe("Write it");
    expect(textOf(root, ".cron-prompt__facts")).toBe(
      ["Every 1m", "openai/gpt", t("cron.form.announceDefault")].join(" · "),
    );
    const edit = get(root, testId("cron-edit"));
    expect(edit.textContent?.trim()).toBe(t("cron.detail.edit"));
    edit.click();
    expect(onOpenJobSettings).toHaveBeenCalledExactlyOnceWith(job);
    await update({ canManage: false });
    expect(edit.textContent?.trim()).toBe(t("cron.detail.settingsTab"));
    expect(textOf(root, ".cron-admin-note")).toBe(t("cron.adminRequired"));
    for (const id of ["cron-run-now", "cron-toggle-enabled"]) {
      expect(root.querySelector(testId(id))).toBeNull();
    }
    expect(root.querySelector(".cron-job-menu")).toBeNull();
  });

  it("shows new facts of the same job", async () => {
    const job = createCronJob("job-runtime", {
      trigger: { script: "json({ fire: false })" },
      state: { triggerEvalCount: 1 },
    });
    const { root, update } = await detail({ editingJob: job });
    const checks = () => textOf(root, `${testId("cron-condition-activity")} dd`);
    const state = () => textOf(root, testId("cron-toggle-enabled"));
    expect([checks(), state()]).toEqual(["1", t("cron.detail.active")]);
    // The state changes the job that it already gave to the page.
    Object.assign(job, { enabled: false, state: { triggerEvalCount: 2 } });
    await update({});
    expect([checks(), state()]).toEqual(["2", t("cron.detail.paused")]);
  });

  it("is turned on and off only by the page", async () => {
    const onToggle = vi.fn();
    const job = createCronJob("job-1");
    const { root, update } = await detail({ editingJob: job, onToggle });
    const toggle = get<HTMLElement & { toggled: boolean; disabled: boolean }>(
      root,
      `${testId("cron-toggle-enabled")} cds-toggle`,
    );
    const press = () =>
      toggle.dispatchEvent(
        new CustomEvent("cds-toggle-changed", { detail: { toggled: !toggle.toggled } }),
      );
    press();
    expect(onToggle).toHaveBeenCalledExactlyOnceWith(job, false);
    expect(toggle.toggled).toBe(true);
    await update({ busy: true, toggleSavingJobId: job.id });
    expect(toggle.disabled).toBe(false);
    press();
    expect(onToggle).toHaveBeenCalledOnce();
    await update({ toggleSavingJobId: null });
    expect(toggle.disabled).toBe(true);
    await update({ busy: false, connected: false });
    expect(toggle.disabled).toBe(true);
    expect(get(root, testId("cron-run-now"))).toMatchObject({ disabled: true });
  });

  it("is copied or removed from its menu", async () => {
    const onClone = vi.fn();
    const onRemove = vi.fn(async () => undefined);
    const job = createCronJob("job-1");
    const { root, update } = await detail({ editingJob: job, onClone, onRemove });
    const trigger = get(root, ".cron-job-menu__trigger");
    expect(trigger.getAttribute("aria-label")).toBe(
      t("cron.actions.moreJob", { name: "Daily ping" }),
    );
    const item = async (label: string) => {
      if (trigger.getAttribute("aria-expanded") !== "true") trigger.click();
      return await vi.waitFor(() => {
        const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
          (candidate) => candidate.textContent?.trim() === t(label),
        );
        expect(found).toBeDefined();
        return found!;
      });
    };
    (await item("cron.actions.clone")).click();
    expect(onClone).toHaveBeenCalledExactlyOnceWith(job);
    (await item("cron.actions.remove")).click();
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(job);
    await update({ connected: false });
    const remove = await item("cron.actions.remove");
    expect(remove.matches(":disabled, [aria-disabled='true']")).toBe(true);
  });

  it("can be accepted by the person it is handed to", async () => {
    const onAcceptTransfer = vi.fn(async () => undefined);
    const gateway = createCronGateway(cronClient(async () => ({})));
    gateway.publish({ selfUser: { id: "alex" } as never });
    const job = createCronJob("job-1", { pendingOwnerProfileId: "alex" });
    const { root, update } = await detail({
      editingJob: job,
      gateway: gateway.gateway,
      ownerOptions: [{ value: "alex", label: "Alex" }],
      onAcceptTransfer,
    });
    expect(textOf(root, testId("cron-transfer-pending"))).toContain(
      t("cron.form.transferOffered", { name: "Alex" }),
    );
    const accept = get<HTMLElement & { disabled: boolean }>(root, testId("cron-accept-transfer"));
    expect(accept.textContent?.trim()).toBe(t("cron.form.acceptTransfer"));
    accept.click();
    expect(onAcceptTransfer).toHaveBeenCalledExactlyOnceWith(job);
    await update({ busy: true });
    expect(accept.disabled).toBe(true);
    accept.click();
    expect(onAcceptTransfer).toHaveBeenCalledOnce();
    gateway.publish({ selfUser: { id: "someone" } as never });
    await update({ busy: false });
    expect(get(root, testId("cron-accept-transfer")).textContent?.trim()).toBe(
      t("cron.form.cancelTransfer"),
    );
  });

  it("says when its permissions have to be given again", async () => {
    const job = createCronJob("job-1", { reauthorizationRequired: true });
    const { root, update } = await detail({ editingJob: job });
    expect(root.textContent).toContain(t("cron.attention.reauthorizationNotice"));
    await update({ editingJob: { ...job, transferBlockedBySuspension: true } });
    expect(root.textContent).not.toContain(t("cron.attention.reauthorizationNotice"));
  });

  it("takes the focus to its title after the control that had it is gone", async () => {
    const job = createCronJob("job-1");
    const { root, update } = await detail({ editingJob: job });
    const edit = get(root, testId("cron-edit"));
    edit.tabIndex = 0;
    edit.focus();
    expect(document.activeElement).toBe(edit);
    await update({ detailTab: "settings" });
    expect(document.activeElement).toBe(get(root, ".cron-detail-title"));
  });
});

it("notes the next run of a one-time automation only while it differs from its date", async () => {
  const at = "2026-10-30T12:00:56.789Z";
  const next = Date.parse("2026-10-30T12:10:00Z");
  const job = createCronJob("continuation", {
    schedule: { kind: "at", at },
    state: { nextRunAtMs: next },
  });
  const { root, update } = await renderCronView({
    editingJob: job,
    form: jobToForm(job, DEFAULT_CRON_FORM),
  });
  const note = () => textOf(root, `.cron-detail-header ${testId("cron-schedule-runtime")}`) ?? null;
  expect(note()).toBe(`Next activity at ${formatMs(next)}`);
  const input = get<HTMLInputElement>(root, "#cron-schedule-at");
  expect(input.value).toBe(formatDateTimeLocal(at));
  for (const [state, enabled, expected] of [
    [{ nextRunAtMs: next + 60_000 }, true, `Next activity at ${formatMs(next + 60_000)}`],
    [{ nextRunAtMs: next, runningAtMs: next }, true, "Running"],
    [{ nextRunAtMs: next }, false, "Paused"],
    [
      { autoDisabled: { reason: "consecutive-failures", atMs: next, consecutiveErrors: 10 } },
      false,
      "No further run is scheduled.",
    ],
    [
      {
        admissionDeferred: { reason: "Agent is busy", sinceMs: next, attempts: 2, retryAtMs: next },
      },
      true,
      `Waiting: Agent is busy since ${formatMs(next)}`,
    ],
    [{ nextRunAtMs: Date.parse(at) }, true, null],
    [{}, true, "No next run scheduled"],
  ] as const) {
    await update({ editingJob: { ...job, state, enabled } });
    expect(note()).toBe(expected);
    expect(root.querySelector("#cron-schedule-at")).toBe(input);
    expect(input.value).toBe(formatDateTimeLocal(at));
  }
  const draft = formatDateTimeLocal("2026-11-01T12:00:00Z");
  await update({ form: { ...jobToForm(job, DEFAULT_CRON_FORM), scheduleAt: draft } });
  expect(note()).toBeNull();
});

it("reads nothing about access from a reader's gateway", async () => {
  const gateway = createCronGateway(cronClient(async () => ({})));
  gateway.publish({ hello: operatorHello(["operator.read"]) });
  const { root } = await renderCronView({
    editingJob: createCronJob("job-1", { payload: { kind: "command", argv: ["ls"] } as never }),
    gateway: gateway.gateway,
    detailTab: "history",
  });
  expect(root.querySelector(testId("cron-run-now"))).toBeNull();
});
