import type { CronJob } from "@ui/api/types.ts";
import { clearCronInventory } from "@ui/lib/cron/inventory-connection.ts";
import {
  callsFor,
  createCronContext,
  createCronGateway,
  createCronJob,
  cronClient,
  cronJobChanged,
  cronRpc,
  cronRun,
  expectCalls,
  listResponse,
  mountCronPage,
  operatorHello,
  runsResponse,
  scheduledJob,
  settle,
  waitFor,
} from "./testing/cron-fixture";

const idOf = (params: unknown) => (params as { id: string }).id;

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it.each([
  { from: "the selected agent", scopeId: "writer" },
  { from: "the view of all agents", scopeId: null },
])("creates an automation for the intended agent from $from", async ({ scopeId }) => {
  const request = cronRpc();
  const mounted = mountCronPage(request, { scopeId });
  if (!scopeId) {
    mounted.agentSelection.select("writer");
  }
  await settle();
  expectCalls(request, ["models.list"], 0);
  mounted.page.actions.onOpenCreate();
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("models.list", { agentId: "writer", view: "configured" }),
  );
  mounted.page.actions.onFormChange({ payloadText: "Run for the selected agent" });
  mounted.page.actions.onSubmit();
  await waitFor(() => expect(callsFor(request, "cron.add")).toHaveLength(1));
  expect(callsFor(request, "cron.add")[0]?.[1]).toMatchObject({
    agentId: "writer",
    name: undefined,
    delivery: { mode: "none" },
  });
});

it.each([
  { outcome: "queued", result: { ok: true, enqueued: true, runId: "run-alpha" } },
  { outcome: "invalid", result: { ok: true, ran: false, reason: "invalid-spec" } },
])("keeps the selected history after an earlier job's $outcome run", async ({ result }) => {
  const alpha = scheduledJob("alpha", { name: "Alpha task" });
  const beta = scheduledJob("beta", { name: "Beta task" });
  const selected = runsResponse([cronRun({ jobId: "beta", ts: 2, summary: "Beta history" })]);
  const run = Promise.withResolvers<unknown>();
  const firstBeta = Promise.withResolvers<typeof selected>();
  let betaReads = 0;
  const request = cronRpc({
    "cron.list": () => listResponse([alpha, beta]),
    "cron.get": (params) => (idOf(params) === "alpha" ? alpha : beta),
    "cron.run": () => run.promise,
    "cron.runs": (params) => {
      if ((params as { id?: string }).id !== "beta") {
        return runsResponse([cronRun({ jobId: "alpha", summary: "Other history" })]);
      }
      betaReads += 1;
      return betaReads === 1 ? firstBeta.promise : selected;
    },
  });
  const mounted = mountCronPage(request);
  await waitFor(() => expect(mounted.view.jobs).toHaveLength(2));
  mounted.page.selectJob(alpha);
  await settle();
  mounted.page.actions.onRun(alpha);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("cron.run", { id: "alpha", mode: "force" }),
  );
  mounted.page.selectJob(beta);
  await waitFor(() => expect(betaReads).toBe(1));
  mounted.gateway.emit("cron", { jobId: "alpha", action: "finished" });
  run.resolve(result);
  await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(0));
  firstBeta.resolve(selected);
  await waitFor(() =>
    expect(mounted.view.runs.map((entry) => entry.summary)).toEqual(["Beta history"]),
  );
  expect(mounted.view).toMatchObject({ detailTab: "history", editingJob: { id: "beta" } });
});

it("shows a rename in the open automation without replacing an active edit", async () => {
  let job = scheduledJob("digest", { name: "Morning digest", configRevision: "original" });
  const request = cronRpc({ "cron.get": () => job, "cron.list": () => listResponse([job]) });
  const mounted = mountCronPage(request);
  const { actions } = mounted.page;
  mounted.route("?job=digest");
  await waitFor(() => expect(mounted.view.editingJob?.name).toBe("Morning digest"));
  job = { ...job, name: "Release digest", configRevision: "renamed" };
  mounted.gateway.emit();
  await waitFor(() => expect(mounted.view.editingJob?.name).toBe("Release digest"));
  await settle();
  request.mockClear();
  actions.onOpenJobSettings(job);
  await settle();
  expectCalls(request, ["cron.list", "cron.status", "cron.get", "cron.runs"], 0);
  expect(mounted.view.form.name).toBe("Release digest");
  actions.onFormChange({ name: "My draft" });
  job = {
    ...job,
    name: "Evening digest",
    schedule: { kind: "every", everyMs: 45 * 60_000 },
    configRevision: "renamed-again",
  };
  mounted.gateway.emit();
  await waitFor(() => expect(mounted.view.jobs[0]?.name).toBe("Evening digest"));
  await settle();
  expect(mounted.view).toMatchObject({
    form: { name: "My draft" },
    editingJob: { configRevision: "renamed" },
  });
  clearCronInventory(mounted.client);
  request.mockClear();
  actions.onCancelEdit();
  await waitFor(() => expect(mounted.view.editingJob?.name).toBe("Evening digest"));
  await settle();
  expect(mounted.view.detailTab).toBe("history");
  expectCalls(request, ["cron.status", "cron.get", "cron.runs"], 1);
  actions.onOpenJobSettings(job);
  expect(mounted.view).toMatchObject({
    form: { name: "Evening digest", everyAmount: "45" },
    editingJob: { configRevision: "renamed-again" },
  });
  expectCalls(request, ["cron.list"], 0);
});

it("follows a pause in the open form", async () => {
  const job = scheduledJob("job-1", { configRevision: "enabled" });
  const paused = { ...job, enabled: false, configRevision: "paused" };
  let current = job;
  const request = cronRpc({
    "cron.list": () => listResponse([current]),
    "cron.get": () => current,
    "cron.update": () => {
      current = paused;
      return paused;
    },
  });
  const mounted = mountCronPage(request);
  mounted.page.selectJob(job);
  expect(mounted.view.form.enabled).toBe(true);
  mounted.page.actions.onToggle(job, false);
  expect(mounted.view).toMatchObject({ busy: true, toggleSavingJobId: "job-1" });
  await waitFor(() => expect(mounted.view.form.enabled).toBe(false));
  await waitFor(() => expect(mounted.view.toggleSavingJobId).toBeNull());
  expect(callsFor(request, "cron.update").map(([, params]) => params)).toEqual([
    { id: "job-1", expectedConfigRevision: "enabled", patch: { enabled: false } },
  ]);
});

describe("pacing", () => {
  const pacedJob = (overrides: Partial<CronJob> = {}) =>
    scheduledJob("paced", {
      name: "Daily ping",
      pacing: { min: "5m", max: "1h" },
      delivery: { mode: "none" },
      configRevision: "paced",
      ...overrides,
    });
  const oneTime = { scheduleKind: "at", scheduleAt: "2099-01-01T12:00" } as const;

  it.each([
    {
      copy: "its maximum",
      source: pacedJob({ schedule: { kind: "cron", expr: "0 9 * * *" }, pacing: { max: "1h" } }),
      once: false,
    },
    { copy: "none for a one-time copy", source: pacedJob(), once: true },
  ])("duplicates $copy", async ({ source, once }) => {
    const original = structuredClone(source);
    const request = cronRpc({ "cron.add": () => ({ id: "paced-copy" }) });
    const mounted = mountCronPage(request);
    mounted.page.actions.onClone(source);
    expect(mounted.view.form.name).toBe("Daily ping copy");
    if (once) {
      mounted.page.actions.onFormChange(oneTime);
    }
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(mounted.view.createOpen).toBe(false));
    const added = callsFor(request, "cron.add")[0]?.[1];
    expect(added).toMatchObject({
      name: "Daily ping copy",
      schedule: { kind: once ? "at" : "cron" },
    });
    if (once) {
      expect(added).not.toHaveProperty("pacing");
    } else {
      expect(added).toHaveProperty("pacing", { max: "1h" });
    }
    expectCalls(request, ["cron.update"], 0);
    expect(source).toEqual(original);
  });

  it.each([false, true])("is kept by an edit, unless it becomes one-time (%s)", async (once) => {
    const source = pacedJob();
    const saved = { ...source, name: "Edited task", configRevision: "saved" };
    let current = source;
    const request = cronRpc({
      "cron.get": () => current,
      "cron.update": () => {
        current = saved;
        return saved;
      },
    });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(source, null, true);
    mounted.page.actions.onFormChange({ name: saved.name, ...(once ? oneTime : {}) });
    expect(mounted.view.canSubmit).toBe(true);
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("saved"));
    const update = callsFor(request, "cron.update")[0]?.[1];
    expect(update).toMatchObject({
      id: "paced",
      expectedConfigRevision: "paced",
      patch: { name: "Edited task" },
    });
    if (once) {
      expect(update).toMatchObject({ patch: { schedule: { kind: "at" }, pacing: null } });
    } else {
      expect(update).not.toHaveProperty("patch.pacing");
    }
  });
});

describe("a conflicting change", () => {
  it.each(["save", "toggle"])(
    "is recovered outside the active filter before the %s is repeated",
    async (operation) => {
      const stale = scheduledJob("filtered", { name: "Loaded name", configRevision: "stale" });
      const current: CronJob = {
        ...stale,
        name: "Authoritative name",
        description: "Latest definition",
        updatedAtMs: 2,
        configRevision: "current",
      };
      let updates = 0;
      const request = cronRpc({
        "cron.list": (params) =>
          listResponse((params as { query?: string }).query === "nothing" ? [] : [stale]),
        "cron.get": () => (updates ? current : stale),
        "cron.update": () => {
          updates += 1;
          if (updates === 1) {
            throw cronJobChanged();
          }
          return { ...current, enabled: false, configRevision: "retried" };
        },
      });
      const mounted = mountCronPage(request);
      const { actions } = mounted.page;
      await waitFor(() => expect(mounted.view.jobs).toHaveLength(1));
      mounted.page.selectJob(stale, null, true);
      mounted.cron.cronJobsQuery = "nothing";
      actions.onFormChange({ name: "My stale edit" });
      mounted.gateway.emit();
      await waitFor(() => expect(mounted.view.jobs).toEqual([]));
      const act = () =>
        operation === "save"
          ? actions.onSubmit()
          : actions.onToggle(mounted.view.editingJob!, false);
      act();
      await waitFor(() => expect(mounted.view.editingJob).toEqual(current));
      await waitFor(() => expect(mounted.view.busy).toBe(false));
      expect(mounted.view).toMatchObject({ jobs: [], form: { name: "Authoritative name" } });
      expect(mounted.view.error).toContain(
        operation === "save"
          ? "Review the latest settings shown here, then reapply your edits."
          : "Review the latest settings before trying again.",
      );
      expect(updates).toBe(1);
      act();
      await waitFor(() => expect(updates).toBe(2));
      await waitFor(() => expect(mounted.view.busy).toBe(false));
      expect(callsFor(request, "cron.update").map(([, params]) => params)).toEqual([
        expect.objectContaining({ expectedConfigRevision: "stale" }),
        expect.objectContaining({ expectedConfigRevision: "current" }),
      ]);
      expect(mounted.view.error).toBeNull();
    },
  );

  it.each(["another automation", "a reopened editor", "another gateway"])(
    "does not touch %s when the definition arrives late",
    async (destination) => {
      const job = createCronJob("conflict-origin", { configRevision: "stale" });
      const other = createCronJob("new-selection", { configRevision: "other" });
      const latest = { ...job, name: "Latest original", configRevision: "current" };
      const pending = Promise.withResolvers<CronJob>();
      let conflicted = false;
      let lateReads = 0;
      const request = cronRpc({
        "cron.list": () => listResponse([job, other]),
        "cron.update": () => {
          conflicted = true;
          throw cronJobChanged();
        },
        "cron.get": () => {
          if (!conflicted) {
            return job;
          }
          lateReads += 1;
          return pending.promise;
        },
      });
      const mounted = mountCronPage(request);
      await waitFor(() => expect(mounted.view.jobs).toHaveLength(2));
      mounted.page.selectJob(job);
      await settle();
      const original = mounted.cron;
      mounted.page.actions.onToggle(job, false);
      await waitFor(() => expect(lateReads).toBe(1));
      if (destination === "another gateway") {
        mounted.replaceContext(
          createCronContext(createCronGateway(cronClient(cronRpc())).gateway).context,
        );
      } else if (destination === "a reopened editor") {
        mounted.page.actions.onClosePanel();
      }
      mounted.page.selectJob(destination === "a reopened editor" ? job : other);
      await settle();
      mounted.page.actions.onFormChange({ name: "Newer unsaved intent" });
      mounted.cron.cronError = "Newer editor feedback";
      mounted.page.publish();
      const { cronEditingJob, cronForm } = mounted.cron;
      pending.resolve(latest);
      await waitFor(() => expect(original.cronMutations.size).toBe(0));
      await settle();
      expect(mounted.cron.cronEditingJob).toBe(cronEditingJob);
      expect(mounted.cron.cronForm).toBe(cronForm);
      expect(mounted.view).toMatchObject({
        form: { name: "Newer unsaved intent" },
        error: "Newer editor feedback",
      });
      expectCalls(request, ["cron.update"], 1);
    },
  );
});

it.each(["show all runs", "another job", "another gateway"])(
  "respects %s when the connection returns",
  async (intent) => {
    const linked = createCronJob("linked", { name: "Linked automation" });
    const other = createCronJob("other", { name: "Other automation" });
    let refreshed = false;
    const request = cronRpc({
      "cron.list": () => listResponse([linked, other]),
      "cron.get": (params) => {
        const job = idOf(params) === "linked" ? linked : other;
        return refreshed ? { ...job, name: `Fresh ${job.name}`, configRevision: "refreshed" } : job;
      },
    });
    const client = cronClient(request);
    const mounted = mountCronPage(client);
    let gateway = mounted.gateway;
    mounted.route("?job=linked&run=target");
    await waitFor(() => expect(mounted.view.editingJob?.id).toBe("linked"));
    let expected: string | null = "Fresh Linked automation";
    if (intent === "show all runs") {
      mounted.page.actions.onRunsFiltersChange({ cronRunsRunId: null });
      expect(mounted.search).toBe("?job=linked");
    } else if (intent === "another job") {
      mounted.page.actions.onClosePanel();
      mounted.page.selectJob(other);
      expected = "Fresh Other automation";
    } else {
      gateway = createCronGateway(client);
      mounted.replaceContext(createCronContext(gateway.gateway).context);
      expected = null;
    }
    await settle();
    refreshed = true;
    gateway.publish({ phase: "reconnecting" });
    gateway.publish({ phase: "connected", hello: operatorHello(["operator.admin"]) });
    await waitFor(() => expect(mounted.view.editingJob?.name ?? null).toBe(expected));
    await settle();
    expect(mounted.view.editingJob?.name ?? null).toBe(expected);
    expect(mounted.view.highlightedRunId ?? null).toBeNull();
    if (expected) {
      expect(callsFor(request, "cron.runs").at(-1)?.[1]).toMatchObject({
        id: intent === "another job" ? "other" : "linked",
        runId: undefined,
      });
    }
  },
);
