import { DEFAULT_CRON_FORM } from "@ui/lib/cron/editor-state.ts";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import type { CronJob, CronJobsListResult } from "@ui/api/types.ts";
import { startCronClone } from "@ui/lib/cron/index.ts";
import { updateCronRunsFilter } from "@ui/lib/cron/runs.ts";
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
  waitFor,
} from "./testing/cron-fixture";

const refreshMethods = ["cron.status", "cron.list"];
const idOf = (params: unknown) => (params as { id: string }).id;

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("starts after the first render and stops with its context", async () => {
  const request = cronRpc({ "cron.list": () => listResponse([createCronJob("a")]) });
  const mounted = mountCronPage(request);
  await waitFor(() => expect(mounted.view.jobs.map((job) => job.id)).toEqual(["a"]));
  expect(mounted.view).toMatchObject({ mode: "overview", attached: true, canCreate: true });
  expectCalls(request, refreshMethods, 1);
  mounted.destroy();
  request.mockClear();
  mounted.gateway.emit();
  mounted.gateway.publish({ phase: "stopped" });
  mounted.gateway.publish({ phase: "connected" });
  await settle();
  expect(request).not.toHaveBeenCalled();
});

describe("job links", () => {
  it.each(["visible", "later page"])("opens linked history for a job on %s", async (placement) => {
    const job = scheduledJob("linked-job", { agentId: "main", name: "Linked automation" });
    const request = cronRpc({
      "cron.list": () => listResponse(placement === "visible" ? [job] : []),
      "cron.get": () => job,
      "cron.runs": (params) =>
        runsResponse(
          (params as { runId?: string }).runId
            ? [cronRun({ runId: "cron:linked-job:1", jobId: job.id, summary: "Linked run" })]
            : [cronRun({ runId: "recent", ts: 2, jobId: job.id })],
        ),
    });
    const mounted = mountCronPage(request);
    const filters = {
      cronRunsQuery: "older search",
      cronRunsStatuses: ["error" as const],
      cronRunsDeliveryStatuses: ["not-delivered" as const],
    };
    updateCronRunsFilter(mounted.cron, filters);
    mounted.route("?job=linked-job&run=cron%3Alinked-job%3A1");
    expect(mounted.view.unresolvedJob).toBe(true);
    await waitFor(() => {
      expect(mounted.view).toMatchObject({
        mode: "job",
        detailTab: "history",
        unresolvedJob: false,
        highlightedRunId: "cron:linked-job:1",
        runsState: "ready",
      });
      expect(mounted.view.runs.map((run) => run.summary)).toEqual(["Linked run"]);
    });
    expect(callsFor(request, "models.list")).toHaveLength(0);
    expect(request).toHaveBeenCalledWith(
      "cron.runs",
      expect.objectContaining({ id: job.id, runId: "cron:linked-job:1", query: undefined }),
    );
    updateCronRunsFilter(mounted.cron, filters);
    mounted.page.actions.onRunsFiltersChange({ cronRunsRunId: null });
    await waitFor(() => expect(mounted.view.runs[0]?.runId).toBe("recent"));
    expect(mounted.search).toBe("?job=linked-job");
    expect(callsFor(request, "cron.runs").at(-1)?.[1]).toMatchObject({
      runId: undefined,
      query: "older search",
      statuses: ["error"],
    });
    mounted.page.actions.onOpenJobSettings(job);
    expect(mounted.view.detailTab).toBe("settings");
    await waitFor(() => expect(callsFor(request, "models.list")).toHaveLength(1));
  });

  it.each([
    "selecting another job",
    "changing agent scope",
    "opening another link",
    "disconnecting",
  ])("ignores a pending job link after %s", async (action) => {
    const linked = createCronJob("linked-job");
    const selected = createCronJob("selected-job");
    const pending = Promise.withResolvers<CronJob>();
    const request = cronRpc({
      "cron.get": (params) => (idOf(params) === linked.id ? pending.promise : selected),
      "cron.list": () => listResponse([selected]),
    });
    const mounted = mountCronPage(request);
    mounted.route("?job=linked-job");
    await waitFor(() => expect(request).toHaveBeenCalledWith("cron.get", { id: linked.id }));
    let expected: string | null = null;
    if (action === "selecting another job") {
      mounted.page.selectJob(selected);
      expected = selected.id;
    } else if (action === "changing agent scope") {
      mounted.agentSelection.setScope("writer");
    } else if (action === "opening another link") {
      mounted.route("?job=selected-job");
      expected = selected.id;
    } else {
      mounted.gateway.publish({ phase: "stopped" });
    }
    await waitFor(() => expect(mounted.cron.cronEditingJob?.id ?? null).toBe(expected));
    pending.resolve(linked);
    await settle();
    expect(mounted.cron.cronEditingJob?.id ?? null).toBe(expected);
    expect(mounted.cron.cronError).toBeNull();
  });

  it("reports a failed link and clears it when another link opens", async () => {
    const job = createCronJob("current-job");
    const request = cronRpc({
      "cron.get": (params) => {
        if (idOf(params) === "removed-job") {
          throw new GatewayRequestError({ code: "INVALID_REQUEST", message: "No longer exists" });
        }
        return job;
      },
    });
    const mounted = mountCronPage(request);
    mounted.route("?job=current-job");
    await waitFor(() => expect(mounted.view.editingJob?.id).toBe(job.id));
    mounted.route("?job=removed-job");
    expect(mounted.view.editingJob).toBeNull();
    await waitFor(() => expect(mounted.view.error).toContain("No longer exists"));
    mounted.route("?job=current-job");
    await waitFor(() => expect(mounted.view.editingJob?.id).toBe(job.id));
    expect(mounted.view.error).toBeNull();
  });

  it("opens a clone link as a new draft, for administrators only", async () => {
    const job = scheduledJob("source", { ownerProfileId: "alex" });
    const mounted = mountCronPage(cronRpc({ "cron.get": () => job }));
    mounted.gateway.publish({ selfUser: { id: "sam", identity: { type: "profile", id: "sam" } } });
    mounted.route("?job=source&clone");
    await waitFor(() => expect(mounted.view).toMatchObject({ mode: "create", cloning: true }));
    expect(mounted.view.form).toMatchObject({ name: "Nightly digest copy", ownerProfileId: "sam" });
  });

  it.each([true, false])(
    "keeps the draft only for a link to the same job (%s)",
    async (sameJob) => {
      const original = createCronJob("linked-job", { configRevision: "original" });
      const target = createCronJob(sameJob ? original.id : "other-job", {
        name: "Refreshed job",
        configRevision: "refreshed",
      });
      let job = original;
      const request = cronRpc({ "cron.get": () => ({ ...job }) });
      const mounted = mountCronPage(request);
      mounted.route("?job=linked-job&tab=settings");
      await waitFor(() => expect(mounted.view.detailTab).toBe("settings"));
      await waitFor(() => expect(mounted.view.editingJob).not.toBeNull());
      const opened = mounted.cron.cronEditingJob;
      mounted.page.actions.onFormChange({ name: "Unsaved draft" });
      job = target;
      mounted.route(`?job=${target.id}&run=linked-run`);
      await waitFor(() => expect(mounted.view.highlightedRunId).toBe("linked-run"));
      mounted.route(`?job=${target.id}&tab=settings`);
      await waitFor(() =>
        expect(mounted.view.form.name).toBe(sameJob ? "Unsaved draft" : "Refreshed job"),
      );
      expect(mounted.cron.cronEditingJob === opened).toBe(sameJob);
    },
  );
});

it("scrolls a linked run into view once per opening, when its row exists", async () => {
  const job = createCronJob("linked-job");
  const entry = cronRun({ jobId: job.id, runId: "public", runAtMs: 10 });
  const request = cronRpc({ "cron.get": () => job, "cron.runs": () => runsResponse([entry]) });
  const mounted = mountCronPage(request);
  const row = document.createElement("div");
  const scroll = vi.fn();
  row.scrollIntoView = scroll;
  mounted.route("?job=linked-job&run=cron%3Alinked-job%3A10");
  await waitFor(() => expect(mounted.view.runs).toHaveLength(1));
  await settle();
  expect(scroll).not.toHaveBeenCalled();
  const forget = mounted.page.registerRun(row, () => entry);
  await settle();
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "nearest" });
  mounted.page.publish();
  await settle();
  expect(scroll).toHaveBeenCalledOnce();

  forget();
  mounted.route("");
  mounted.page.actions.onClosePanel();
  mounted.route("?job=linked-job&run=cron%3Alinked-job%3A10");
  await waitFor(() => expect(mounted.view.editingJob).not.toBeNull());
  await settle();
  expect(scroll).toHaveBeenCalledOnce();
  mounted.page.registerRun(row, () => entry);
  mounted.destroy();
  await settle();
  expect(scroll).toHaveBeenCalledOnce();
});

it("retries only the failed history page", async () => {
  const job = scheduledJob("garden");
  const page = (ts: number, more: boolean) => ({
    ...runsResponse([cronRun({ jobId: job.id, ts, summary: `Run ${ts}` })]),
    hasMore: more,
    nextOffset: more ? 1 : null,
  });
  let fail = true;
  const request = cronRpc({
    "cron.get": () => job,
    "cron.runs": (params) => {
      if ((params as { offset: number }).offset !== 1) {
        return page(2, true);
      }
      if (fail) {
        throw new GatewayRequestError({ code: "UNAVAILABLE", message: "History unavailable" });
      }
      return page(1, false);
    },
  });
  const mounted = mountCronPage(request);
  mounted.route("?job=garden");
  await waitFor(() => expect(mounted.view.runsHasMore).toBe(true));
  mounted.page.actions.onLoadMoreRuns();
  expect(mounted.view.runsLoadingMore).toBe(true);
  await waitFor(() => expect(mounted.view.runsError?.reason).toBe("more"));
  expect(mounted.view.runs).toHaveLength(1);
  const failed = callsFor(request, "cron.runs").at(-1);
  fail = false;
  mounted.page.actions.onRetryRuns();
  await waitFor(() => expect(mounted.view.runs.map((run) => run.ts)).toEqual([2, 1]));
  expect(callsFor(request, "cron.runs").at(-1)).toEqual(failed);
  expect(callsFor(request, "cron.run")).toHaveLength(0);
});

describe("editor", () => {
  it("allows an offline draft but not its submission", async () => {
    const request = cronRpc();
    const client = cronClient(request);
    const gateway = createCronGateway(client, false);
    gateway.publish({ phase: "reconnecting", hello: operatorHello(["operator.admin"]) });
    const mounted = mountCronPage(client, { gateway });
    mounted.page.actions.onOpenCreate();
    mounted.page.actions.onFormChange({ name: "Offline draft", payloadText: "Review it" });
    expect(mounted.view).toMatchObject({ canSubmit: false, connected: false, mode: "create" });
    mounted.page.actions.onSubmit();
    await settle();
    expect(callsFor(request, "cron.add")).toHaveLength(0);
    expect(callsFor(request, "models.list")).toHaveLength(0);
    expect(mounted.view.form.name).toBe("Offline draft");
  });

  it("does not treat an accepted edit as completion of a newer clone", async () => {
    const job = createCronJob("earlier-edit", {
      name: "Garden reminder",
      configRevision: "one",
    });
    const saved = Promise.withResolvers<CronJob>();
    const request = cronRpc({ "cron.get": () => job, "cron.update": () => saved.promise });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(job, null, true);
    await settle();
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(callsFor(request, "cron.update")).toHaveLength(1));
    expect(mounted.view.busy).toBe(true);
    mounted.page.actions.onSubmit();
    startCronClone(mounted.cron, job);
    mounted.cron.cronCreateOpen = true;
    mounted.page.publish();
    const draft = mounted.cron.cronForm;
    saved.resolve({ ...job, name: "Earlier edit saved" });
    await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(0));
    expect(callsFor(request, "cron.update")).toHaveLength(1);
    expect(mounted.view).toMatchObject({ mode: "create", editingJob: null });
    expect(mounted.cron.cronForm).toBe(draft);
  });

  it("returns from settings to the history after a save", async () => {
    const job = scheduledJob("digest", { configRevision: "one" });
    const request = cronRpc({
      "cron.get": () => job,
      "cron.update": () => ({ ...job, name: "Renamed", configRevision: "two" }),
    });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(job, null, true);
    mounted.page.actions.onFormChange({ name: "Renamed" });
    mounted.page.actions.onSubmit();
    await waitFor(() =>
      expect(mounted.replace).toHaveBeenCalledWith("cron", { search: "?job=digest" }),
    );
    expect(callsFor(request, "cron.update")[0]?.[1]).toMatchObject({
      id: "digest",
      expectedConfigRevision: "one",
      patch: { name: "Renamed" },
    });
    expect(mounted.view.detailTab).toBe("history");
  });

  it.each(["operator.write", "operator.read"])("rejects mutations with only %s", async (scope) => {
    const job = scheduledJob("access-job");
    const request = cronRpc({ "cron.list": () => listResponse([job]), "cron.get": () => job });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(job);
    await settle();
    mounted.gateway.publish({ hello: operatorHello([scope]) });
    const { actions } = mounted.page;
    actions.onRun(job);
    actions.onToggle(job, false);
    actions.onClone(job);
    actions.onOpenCreate();
    actions.onFormChange({ name: "Changed" });
    actions.onSubmit();
    await actions.onRemove(job);
    await settle();
    expect(mounted.view).toMatchObject({ mode: "job", canManage: false, canCreate: false });
    expect(mounted.view.form.name).toBe(job.name);
    expect(mounted.confirm).not.toHaveBeenCalled();
    for (const method of ["cron.run", "cron.update", "cron.add", "cron.remove"]) {
      expect(callsFor(request, method), method).toHaveLength(0);
    }
  });

  it("recovers a conflicted save before a deliberate retry", async () => {
    const stale = scheduledJob("conflict", { configRevision: "stale" });
    const current = { ...stale, name: "Authoritative", configRevision: "current" };
    let updates = 0;
    const request = cronRpc({
      "cron.get": () => (updates ? current : stale),
      "cron.update": () => {
        updates += 1;
        if (updates === 1) {
          throw Object.assign(new Error("Changed"), { details: { code: "CRON_JOB_CHANGED" } });
        }
        return { ...current, configRevision: "retried" };
      },
    });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(stale, null, true);
    mounted.page.actions.onFormChange({ name: "My stale edit" });
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("current"));
    await waitFor(() => expect(mounted.view.busy).toBe(false));
    expect(mounted.view.form.name).toBe("Authoritative");
    expect(mounted.view.error).toContain("reapply your edits");
    expect(updates).toBe(1);
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(updates).toBe(2));
    expect(
      callsFor(request, "cron.update").map(
        ([, params]) => (params as { expectedConfigRevision: string }).expectedConfigRevision,
      ),
    ).toEqual(["stale", "current"]);
  });

  it("removes a job only after confirmation and leaves its URL", async () => {
    const job = scheduledJob("doomed", { displayName: "Old digest" });
    const request = cronRpc({ "cron.list": () => listResponse([job]), "cron.get": () => job });
    const mounted = mountCronPage(request);
    mounted.confirm.mockResolvedValueOnce(false);
    mounted.route("?job=doomed");
    await waitFor(() => expect(mounted.view.editingJob?.id).toBe("doomed"));
    await mounted.page.actions.onRemove(job);
    expect(mounted.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringContaining("Old digest"), danger: true }),
    );
    expect(callsFor(request, "cron.remove")).toHaveLength(0);
    window.history.replaceState(null, "", "/automations?job=doomed");
    await mounted.page.actions.onRemove(job);
    expect(request).toHaveBeenCalledWith("cron.remove", { id: "doomed" });
    await waitFor(() => expect(mounted.view.mode).toBe("overview"));
    expect(mounted.replace).toHaveBeenCalledWith("cron", { search: "" });
    window.history.replaceState(null, "", "/");
  });

  it.each(["job", "connection"])("does not remove a job whose %s changed", async (change) => {
    let job = scheduledJob("doomed", { updatedAtMs: 1, configRevision: "one" });
    const request = cronRpc({ "cron.get": () => job, "cron.list": () => listResponse([job]) });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(job);
    await settle();
    const answer = Promise.withResolvers<boolean>();
    mounted.confirm.mockReturnValueOnce(answer.promise);
    const removal = mounted.page.actions.onRemove(job);
    if (change === "job") {
      job = { ...job, updatedAtMs: 2, configRevision: "two" };
      mounted.gateway.emit();
      await waitFor(() => expect(mounted.view.editingJob?.updatedAtMs).toBe(2));
    } else {
      mounted.gateway.publish({ phase: "reconnecting" });
      mounted.gateway.publish({ phase: "connected" });
    }
    answer.resolve(true);
    await removal;
    expect(callsFor(request, "cron.remove")).toHaveLength(0);
  });

  it("starts a create patch from the default form and closes it again", () => {
    const mounted = mountCronPage(cronRpc());
    mounted.page.actions.onOpenCreate({ name: "Suggested" });
    expect(mounted.view).toMatchObject({ mode: "create", form: { name: "Suggested" } });
    mounted.page.actions.onClosePanel();
    expect(mounted.view.mode).toBe("overview");
    expect(mounted.view.form.name).toBe(DEFAULT_CRON_FORM.name);
  });
});

describe("refresh", () => {
  it("applies run events without reading the inventory again", async () => {
    const jobs = [
      createCronJob("running", { state: { nextRunAtMs: 100 } }),
      createCronJob("other", { state: { nextRunAtMs: 200 } }),
    ];
    const request = cronRpc({ "cron.list": () => listResponse(structuredClone(jobs)) });
    const mounted = mountCronPage(request);
    await waitFor(() => expect(mounted.view.jobs).toHaveLength(2));
    await settle();
    request.mockClear();
    mounted.gateway.emit("cron", {
      action: "started",
      jobId: "running",
      job: {
        id: "running",
        name: "Daily ping",
        enabled: true,
        updatedAtMs: 1,
        state: { nextRunAtMs: 100, runningAtMs: 100 },
      },
    });
    await settle();
    expect(mounted.view.jobs[0]?.state.runningAtMs).toBe(100);
    expect(callsFor(request, "cron.list")).toHaveLength(0);
  });

  it("coalesces a burst of invalidations into one trailing refresh", async () => {
    const held = Promise.withResolvers<void>();
    let holding = true;
    const fresh = createCronJob("fresh");
    const request = cronRpc({
      "cron.status": async () => {
        await held.promise;
        return { enabled: true, jobs: 0, triggersEnabled: true };
      },
      "cron.list": async () => {
        const stale = holding;
        await held.promise;
        return listResponse(stale ? [] : [fresh]);
      },
      "cron.runs": async () => {
        await held.promise;
        return runsResponse();
      },
    });
    const mounted = mountCronPage(request);
    await settle();
    mounted.route("?activity");
    await settle();
    expect(mounted.view.activityOpen).toBe(true);
    for (let index = 0; index < 20; index += 1) {
      mounted.gateway.emit();
    }
    expectCalls(request, ["cron.status", "cron.list", "cron.runs"], 1);
    holding = false;
    held.resolve();
    await waitFor(() => expect(mounted.view.jobs.map((job) => job.id)).toEqual(["fresh"]));
    await settle();
    expectCalls(request, ["cron.status", "cron.list", "cron.runs"], 2);
  });

  it.each(["disconnect", "reconnect", "agent scope", "gateway source", "unmount"])(
    "drops a pending read on %s",
    async (change) => {
      const held = Promise.withResolvers<CronJobsListResult>();
      let first = true;
      const request = cronRpc({
        "cron.list": () => {
          const pending = first;
          first = false;
          return pending ? held.promise : listResponse([]);
        },
      });
      const mounted = mountCronPage(request);
      await settle();
      if (change === "disconnect" || change === "reconnect") {
        mounted.gateway.publish({ phase: "stopped" });
        if (change === "reconnect") {
          mounted.gateway.publish({ phase: "connected" });
        }
      } else if (change === "agent scope") {
        mounted.agentSelection.setScope("writer");
      } else if (change === "gateway source") {
        mounted.replaceContext(
          createCronContext(createCronGateway(mounted.client).gateway).context,
        );
      } else {
        mounted.destroy();
      }
      held.resolve(listResponse([createCronJob("retired")]));
      await settle();
      expect(mounted.cron.cronJobs.some((job) => job.id === "retired")).toBe(false);
      expect(mounted.cron.cronError).toBeNull();
      if (change === "agent scope") {
        expect(callsFor(request, "cron.list").at(-1)?.[1]).toMatchObject({ agentId: "writer" });
      }
    },
  );

  it.each([{ restartPending: true }, { suspensionPhase: "draining" as const }])(
    "pauses during %j and catches up without replacing the draft",
    async (unavailable) => {
      const request = cronRpc();
      const client = cronClient(request);
      const gateway = createCronGateway(client);
      gateway.publish(unavailable);
      const mounted = mountCronPage(client, { gateway });
      await settle();
      expect(callsFor(request, "cron.list")).toHaveLength(0);
      gateway.publish({ restartPending: false, suspensionPhase: "accepting" });
      await settle();
      expectCalls(request, refreshMethods, 1);
      mounted.page.actions.onOpenCreate({ name: "Unsaved automation" });
      const state = mounted.cron;
      await settle();
      request.mockClear();
      gateway.publish(unavailable);
      gateway.emit("cron");
      await settle();
      expectCalls(request, refreshMethods, 0);
      gateway.publish({ restartPending: false, suspensionPhase: "accepting" });
      await settle();
      expectCalls(request, refreshMethods, 1);
      expect(mounted.cron).toBe(state);
      expect(mounted.view).toMatchObject({ mode: "create", form: { name: "Unsaved automation" } });
    },
  );

  it("does the ten-minute safety refresh only while visible", async () => {
    vi.useFakeTimers();
    const visibility = controlVisibility();
    const request = cronRpc();
    const mounted = mountCronPage(request);
    await vi.advanceTimersByTimeAsync(0);
    request.mockClear();
    visibility("hidden");
    await vi.advanceTimersByTimeAsync(600_000);
    expect(request).not.toHaveBeenCalled();
    visibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    request.mockClear();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(callsFor(request, "cron.list")).toHaveLength(1);
    mounted.destroy();
  });

  it("defers a hidden mount, then reads the current scope once", async () => {
    const visibility = controlVisibility("hidden");
    const request = cronRpc();
    const mounted = mountCronPage(request);
    mounted.gateway.publish({ phase: "stopped" });
    mounted.agentSelection.setScope("writer");
    mounted.gateway.publish({ phase: "connected" });
    mounted.gateway.emit();
    await settle();
    expectCalls(request, refreshMethods, 0);
    visibility("visible");
    globalThis.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(mounted.view.status).not.toBeNull());
    await settle();
    expectCalls(request, refreshMethods, 1);
    expect(callsFor(request, "cron.list")[0]?.[1]).toMatchObject({ agentId: "writer" });
    expect(mounted.channels.refresh).not.toHaveBeenCalled();
  });

  it("explains missing read access and shows nothing from before", async () => {
    const request = cronRpc({ "cron.list": () => listResponse([createCronJob("a")]) });
    const mounted = mountCronPage(request);
    await waitFor(() => expect(mounted.view.jobs).toHaveLength(1));
    request.mockClear();
    mounted.gateway.publish({ hello: operatorHello([]) });
    await settle();
    expect(mounted.view.jobs).toEqual([]);
    expect(mounted.view.listError).toContain("read access");
    expectCalls(request, refreshMethods, 0);
  });

  it("marks a shown result as read and shows run failures as toasts", async () => {
    const job = scheduledJob("digest", {
      state: { lastMeaningfulResult: { atMs: 42 } } as CronJob["state"],
    });
    const request = cronRpc({
      "cron.get": () => job,
      "cron.list": () => listResponse([job]),
      "cron.run": () => {
        throw new GatewayRequestError({ code: "UNAVAILABLE", message: "Runner is busy" });
      },
    });
    const mounted = mountCronPage(request);
    mounted.page.selectJob(job);
    expect(mounted.markAutomationResultRead).toHaveBeenCalledWith("digest", 42);
    mounted.page.actions.onRun(job);
    await waitFor(() =>
      expect(mounted.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: "error",
          message: expect.stringContaining("Runner is busy"),
        }),
      ),
    );
  });
});

describe("reconnect", () => {
  it("keeps draft, filter and jobs while fencing old reads and saves", async () => {
    const job = createCronJob("saved", { name: "Saved automation" });
    const stale = Promise.withResolvers<CronJobsListResult>();
    const save = Promise.withResolvers<CronJob>();
    const list = vi
      .fn<() => unknown>(() => listResponse([job]))
      .mockReturnValueOnce(listResponse([job]))
      .mockReturnValueOnce(stale.promise);
    const mounted = mountCronPage(
      cronRpc({ "cron.list": list, "cron.get": () => job, "cron.update": () => save.promise }),
    );
    await waitFor(() => expect(mounted.view.jobs).toHaveLength(1));
    mounted.page.selectJob(job);
    mounted.page.actions.onFormChange({ name: "Unsaved name", payloadText: "Unsaved prompt" });
    mounted.gateway.emit();
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    mounted.gateway.publish({ phase: "reconnecting", hello: null });
    expect(mounted.view).toMatchObject({
      connected: false,
      form: { name: "Unsaved name", payloadText: "Unsaved prompt" },
    });
    expect(mounted.view.jobs).toHaveLength(1);
    mounted.gateway.publish({ phase: "connected", hello: operatorHello(["operator.admin"]) });
    await waitFor(() => expect(list).toHaveBeenCalledTimes(3));
    stale.resolve(listResponse([]));
    await settle();
    expect(mounted.view.jobs).toHaveLength(1);
    mounted.page.actions.onSubmit();
    expect(mounted.cron.cronMutations.size).toBe(1);
    mounted.gateway.publish({ phase: "reconnecting" });
    mounted.gateway.publish({ phase: "connected" });
    save.resolve({ ...job, name: "Saved by an old request" });
    await settle();
    expect(mounted.view.form.name).toBe("Unsaved name");
    mounted.gateway.publish({ client: cronClient(cronRpc()), phase: "reconnecting" });
    expect(mounted.view.form.name).toBe("");
    expect(mounted.view.jobs).toEqual([]);
  });

  it.each(["keep", "close", "agent scope", "account"])(
    "respects the current selection after %s",
    async (intent) => {
      const linked = createCronJob("linked", { name: "Linked automation" });
      let refreshed = false;
      const mounted = mountCronPage(
        cronRpc({
          "cron.get": () =>
            refreshed ? { ...linked, name: "Fresh", configRevision: "refreshed" } : linked,
        }),
      );
      mounted.route("?job=linked&run=target");
      await waitFor(() => expect(mounted.view.editingJob?.id).toBe("linked"));
      if (intent === "close") {
        mounted.page.actions.onClosePanel();
      } else if (intent === "agent scope") {
        mounted.agentSelection.setScope("writer");
      } else if (intent === "account") {
        const hello = operatorHello(["operator.admin"]);
        mounted.gateway.publish({
          hello: {
            ...hello,
            auth: { role: "operator", scopes: ["operator.admin"], recoveryScope: "someone-else" },
          },
        });
      }
      refreshed = true;
      mounted.gateway.publish({ phase: "reconnecting" });
      mounted.gateway.publish({ phase: "connected" });
      await waitFor(() =>
        expect(mounted.view.editingJob?.name ?? null).toBe(intent === "keep" ? "Fresh" : null),
      );
      expect(mounted.view.highlightedRunId ?? null).toBe(intent === "keep" ? "target" : null);
    },
  );
});
