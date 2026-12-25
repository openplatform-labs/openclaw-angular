import type { AgentsListResult, CronJob, CronJobsListResult } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import {
  callsFor,
  controlVisibility,
  createCronContext,
  createCronGateway,
  createCronJob,
  cronClient,
  cronRpc,
  cronRun,
  expectCalls,
  listResponse,
  mountCronPage,
  operatorHello,
  runsResponse,
  scheduledJob,
  settle,
  viewerProfile,
  waitFor,
} from "./testing/cron-fixture";

const refreshMethods = ["cron.status", "cron.list"];
const schedulerStatus = { enabled: true, jobs: 0, triggersEnabled: true };

/** The first status and list reads stay open until `finish`. */
function heldRefresh() {
  const held = Promise.withResolvers<void>();
  let holding = true;
  const hold = <T>(value: T) => (holding ? held.promise.then(() => value) : value);
  const request = cronRpc({
    "cron.status": () => hold(schedulerStatus),
    "cron.list": () => hold(listResponse([])),
  });
  return {
    request,
    passNext: () => {
      holding = false;
    },
    finish: () => held.resolve(),
  };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("first reads", () => {
  it("shows jobs without waiting for the scheduler and reads each once", async () => {
    const status = Promise.withResolvers<unknown>();
    const list = Promise.withResolvers<CronJobsListResult>();
    const request = cronRpc({
      "cron.status": () => status.promise,
      "cron.list": () => list.promise,
    });
    const mounted = mountCronPage(request);
    await waitFor(() => expect(mounted.cron.cronLoading).toBe(true));
    list.resolve(listResponse([createCronJob("coordinated")]));
    await waitFor(() => expect(mounted.view.jobs.map((job) => job.id)).toEqual(["coordinated"]));
    expect(mounted.view.status).toBeNull();
    status.resolve({ ...schedulerStatus, enabled: false });
    await waitFor(() => expect(mounted.view.status?.enabled).toBe(false));
    expectCalls(request, refreshMethods, 1);
    expectCalls(request, ["cron.runs"], 0);
  });

  it("retries a failed list on request", async () => {
    let failed = true;
    const request = cronRpc({
      "cron.list": () => {
        if (failed) {
          throw new Error("List unavailable");
        }
        return listResponse([createCronJob("retried")]);
      },
    });
    const mounted = mountCronPage(request);
    await waitFor(() => expect(mounted.view.listError).toContain("List unavailable"));
    await settle();
    const reads = callsFor(request, "cron.list").length;
    failed = false;
    await mounted.page.actions.onRefresh();
    expect(mounted.view.jobs.map((job) => job.id)).toEqual(["retried"]);
    expect(mounted.view.listError).toBeNull();
    expect(callsFor(request, "cron.list")).toHaveLength(reads + 1);
  });

  it("reads again for the signed-in person when their profile arrives late", async () => {
    const earlier = Promise.withResolvers<CronJobsListResult>();
    const list = vi
      .fn<() => unknown>(() => listResponse([createCronJob("current-profile")]))
      .mockReturnValueOnce(earlier.promise);
    const mounted = mountCronPage(cronRpc({ "cron.list": list }));
    await waitFor(() => expect(list).toHaveBeenCalledOnce());
    mounted.page.actions.onOpenCreate({ name: "Retained draft" });
    const state = mounted.cron;
    mounted.gateway.publish({ selfUser: viewerProfile("hydrated") });
    earlier.resolve(listResponse([createCronJob("retired-profile")]));
    await waitFor(() =>
      expect(mounted.view.jobs.map((job) => job.id)).toEqual(["current-profile"]),
    );
    expect(mounted.cron).toBe(state);
    expect(mounted.view).toMatchObject({ listError: null, form: { name: "Retained draft" } });
  });

  it.each(["hello", "roster after an unchanged choice", "roster after the editor opens"])(
    "keeps the linked editor when %s supplies the first agent scope",
    async (source) => {
      const job = createCronJob("linked-job", { name: "Linked automation" });
      const unavailable = source === "roster after the editor opens";
      const edited = source !== "hello";
      const roster = Promise.withResolvers<AgentsListResult>();
      const lookup = Promise.withResolvers<CronJob>();
      const models = vi.fn((_params: unknown) => {
        if (unavailable) {
          throw new Error("Current agent catalog unavailable");
        }
        return { models: [] };
      });
      const client = cronClient(
        cronRpc({
          "agents.list": () => roster.promise,
          "cron.get": () => lookup.promise,
          "models.list": models,
        }),
      );
      const gateway = createCronGateway(client, false);
      const agents = createAgentCapability(gateway.gateway);
      const agentSelection = createAgentSelectionCapability(gateway.gateway, agents);
      const mounted = mountCronPage(client, {
        gateway,
        context: (context) => ({ ...context, agents, agentSelection }),
      });
      const openSettings = async () => {
        await waitFor(() => expect(mounted.view.editingJob?.id).toBe(job.id));
        mounted.page.actions.onOpenJobSettings(job);
        await settle();
        expect(mounted.view.detailTab).toBe("settings");
      };
      try {
        mounted.route("?job=linked-job");
        await settle();
        expect(agentSelection.state.scopeId).toBeNull();
        gateway.publish({
          phase: "connected",
          hello: operatorHello(["operator.admin"]),
          assistantAgentId: unavailable ? "previous" : edited ? null : "main",
        });
        await settle();
        if (edited) {
          lookup.resolve(job);
          await openSettings();
          expect(models).not.toHaveBeenCalled();
          mounted.page.actions.onFormChange({ name: "Unsaved name" });
          if (!unavailable) {
            agentSelection.setScope(null);
          }
        }
        roster.resolve({
          defaultId: "main",
          mainKey: "main",
          scope: "per-sender",
          agents: [{ id: "main" }],
        });
        await agents.ensureList();
        expect(agentSelection.state.scopeId).toBe("main");
        lookup.resolve(job);
        if (!edited) {
          await openSettings();
        }
        await waitFor(() => expect(models).toHaveBeenCalledTimes(1));
        expect(models.mock.calls[0]?.[0]).toMatchObject({ agentId: "main" });
        await waitFor(() =>
          expect(mounted.view.modelRead).toEqual(
            unavailable
              ? { phase: "failed", error: "Current agent catalog unavailable" }
              : { phase: "ready", error: null },
          ),
        );
        expect(mounted.view).toMatchObject({
          editingJob: { id: job.id },
          detailTab: "settings",
          form: { name: edited ? "Unsaved name" : job.name },
        });
      } finally {
        mounted.destroy();
        agentSelection.dispose();
        agents.dispose();
      }
    },
  );
});

it("follows the scheduler's condition support after a reconnect", async () => {
  const status = { ...schedulerStatus };
  const request = cronRpc({ "cron.status": () => ({ ...status }) });
  const mounted = mountCronPage(request);
  await waitFor(() => expect(mounted.view.status?.triggersEnabled).toBe(true));
  status.triggersEnabled = false;
  mounted.gateway.publish({ phase: "stopped" });
  expect(mounted.view.status).toMatchObject({ enabled: true, jobs: 0 });
  mounted.gateway.publish({ phase: "connected" });
  await waitFor(() => expect(mounted.view.status?.triggersEnabled).toBe(false));
  expectCalls(request, ["cron.status"], 2);
});

it("moves a finished run's job to its next time without reading the inventory", async () => {
  const jobs = [
    createCronJob("running", { state: { nextRunAtMs: 100, runningAtMs: 100 } }),
    createCronJob("other", { state: { nextRunAtMs: 200 } }),
  ];
  const request = cronRpc({ "cron.list": () => listResponse(structuredClone(jobs)) });
  const mounted = mountCronPage(request);
  await waitFor(() => expect(mounted.view.jobs).toHaveLength(2));
  await settle();
  request.mockClear();
  mounted.gateway.emit("cron", {
    action: "finished",
    jobId: "running",
    status: "ok",
    durationMs: 10,
    job: {
      id: "running",
      name: "Daily ping",
      enabled: true,
      updatedAtMs: 2,
      state: { nextRunAtMs: 300, lastRunAtMs: 100, lastRunStatus: "ok" },
    },
  });
  await settle();
  expect(mounted.view.jobs.map((job) => job.id)).toEqual(["other", "running"]);
  expect(mounted.view.jobs[1]?.state).toMatchObject({ lastRunStatus: "ok", lastDurationMs: 10 });
  expect(mounted.view.jobs[1]?.state.runningAtMs).toBeUndefined();
  expectCalls(request, ["cron.list"], 0);
});

it("refreshes a job outside the list without replacing unsaved settings", async () => {
  const selected = createCronJob("selected", {
    name: "Saved automation",
    configRevision: "saved",
    trigger: { script: "return true" },
    state: { triggerEvalCount: 1 },
  });
  const pending = Promise.withResolvers<CronJob>();
  const trailing = Promise.withResolvers<CronJob>();
  const read = vi
    .fn<() => unknown>(() => trailing.promise)
    .mockReturnValueOnce(selected)
    .mockReturnValueOnce(pending.promise);
  const mounted = mountCronPage(cronRpc({ "cron.get": read }));
  mounted.route("?job=selected&tab=settings");
  await waitFor(() => expect(mounted.view.editingJob).not.toBeNull());
  await settle();
  mounted.page.actions.onFormChange({ name: "Unsaved automation" });
  const { cronEditingJob, cronForm } = mounted.cron;
  mounted.gateway.emit("cron", { jobId: "selected", action: "finished" });
  mounted.gateway.emit("cron", { jobId: "selected", action: "finished" });
  pending.resolve({
    ...selected,
    name: "Remote definition",
    configRevision: "remote",
    state: { triggerEvalCount: 7 },
  });
  trailing.resolve({ ...selected, state: { triggerEvalCount: 9 } });
  await waitFor(() => expect(mounted.view.editingJob?.state.triggerEvalCount).toBe(9));
  expect(read).toHaveBeenCalledTimes(3);
  expect(mounted.view.jobs).toEqual([]);
  expect(mounted.cron.cronEditingJob).toBe(cronEditingJob);
  expect(mounted.cron.cronForm).toBe(cronForm);
  expect(mounted.view).toMatchObject({
    editingJob: { configRevision: "saved" },
    form: { name: "Unsaved automation" },
  });
});

describe("while hidden", () => {
  it.each([true, false])(
    "holds a queued burst until the page is visible (reads finish hidden: %s)",
    async (finishHidden) => {
      const visibility = controlVisibility();
      const { request, passNext, finish } = heldRefresh();
      const mounted = mountCronPage(request);
      await settle();
      mounted.page.actions.onOpenCreate({ name: "Unsaved automation" });
      const current = mounted.cron;
      current.cronJobsQuery = "keep my filter";
      for (let index = 0; index < 20; index += 1) {
        mounted.gateway.emit();
      }
      visibility("hidden");
      passNext();
      if (finishHidden) {
        finish();
        await settle();
      }
      expectCalls(request, refreshMethods, 1);
      visibility("visible");
      globalThis.dispatchEvent(new Event("focus"));
      finish();
      await waitFor(() => expect(mounted.cron.cronLoading).toBe(false));
      await settle();
      expectCalls(request, refreshMethods, 2);
      expect(mounted.cron).toBe(current);
      expect(mounted.view).toMatchObject({ mode: "create", form: { name: "Unsaved automation" } });
      expect(callsFor(request, "cron.list").at(-1)?.[1]).toMatchObject({ query: "keep my filter" });
      expectCalls(request, ["cron.runs"], 0);
    },
  );

  it("catches up with the gateway that replaced the earlier one", async () => {
    const visibility = controlVisibility();
    const { request: earlier, finish } = heldRefresh();
    const mounted = mountCronPage(earlier);
    await settle();
    mounted.gateway.emit();
    visibility("hidden");
    const request = cronRpc();
    const next = createCronGateway(cronClient(request));
    mounted.replaceContext(createCronContext(next.gateway, "writer").context);
    await settle();
    finish();
    await settle();
    expect(request).not.toHaveBeenCalled();
    expectCalls(earlier, refreshMethods, 1);
    earlier.mockClear();
    visibility("visible");
    globalThis.dispatchEvent(new Event("focus"));
    mounted.gateway.emit();
    await settle();
    expectCalls(request, refreshMethods, 1);
    expect(earlier).not.toHaveBeenCalled();
    expect(callsFor(request, "cron.list")[0]?.[1]).toMatchObject({ agentId: "writer" });
  });
});

describe("run history", () => {
  it("is read only while it is shown", async () => {
    const job = scheduledJob("visible-reads");
    const result = runsResponse([cronRun({ jobId: job.id, summary: "Review complete" })]);
    const held = Promise.withResolvers<typeof result>();
    let holding = false;
    const request = cronRpc({
      "cron.list": () => listResponse([job]),
      "cron.get": () => job,
      "cron.runs": () => (holding ? held.promise : result),
    });
    const mounted = mountCronPage(request);
    const summaries = () => mounted.view.runs.map((run) => run.summary);
    await waitFor(() => expect(mounted.view.jobs).toHaveLength(1));
    await settle();
    expectCalls(request, ["cron.runs"], 0);
    mounted.route("?activity");
    await waitFor(() => expect(summaries()).toEqual(["Review complete"]));
    expectCalls(request, ["cron.runs"], 1);

    holding = true;
    mounted.gateway.emit("cron");
    mounted.gateway.emit("cron");
    await settle();
    expectCalls(request, ["cron.runs"], 2);
    mounted.gateway.emit();
    await settle();
    mounted.route("");
    held.resolve(result);
    await settle();
    expectCalls(request, ["cron.runs"], 2);
    holding = false;
    request.mockClear();
    mounted.gateway.emit();
    await settle();
    expectCalls(request, ["cron.runs"], 0);

    mounted.page.selectJob(job);
    await waitFor(() => expect(summaries()).toEqual(["Review complete"]));
    expectCalls(request, ["cron.runs"], 1);
    expect(callsFor(request, "cron.runs")[0]?.[1]).toMatchObject({ scope: "job", id: job.id });
    expect(mounted.channels.refresh).not.toHaveBeenCalled();
    mounted.page.actions.onOpenJobSettings(job);
    await waitFor(() => expect(mounted.channels.refresh).toHaveBeenCalledOnce());
    expect(mounted.ensureConfig).not.toHaveBeenCalled();
    expectCalls(request, ["cron.runs"], 1);
  });

  it("keeps the order of tied runs when it is sorted offline", async () => {
    const request = cronRpc({
      "cron.runs": () =>
        runsResponse([
          cronRun({ ts: 2, runId: "b", summary: "B" }),
          cronRun({ ts: 2, runId: "a", summary: "A" }),
          cronRun({ ts: 1, runId: "c", summary: "C" }),
        ]),
    });
    const mounted = mountCronPage(request);
    const summaries = () => mounted.view.runs.map((run) => run.summary);
    await settle();
    mounted.route("?activity");
    await waitFor(() => expect(summaries()).toEqual(["B", "A", "C"]));
    mounted.gateway.publish({ phase: "stopped" });
    const reads = callsFor(request, "cron.runs").length;
    mounted.page.actions.onRunsFiltersChange({ cronRunsSortDir: "asc" });
    await waitFor(() => expect(summaries()).toEqual(["C", "B", "A"]));
    expect(callsFor(request, "cron.runs")).toHaveLength(reads);
  });
});
