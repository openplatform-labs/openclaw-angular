import type { CronJob } from "@ui/api/types.ts";
import {
  SHARED_OWNER,
  callsFor,
  cronJobChanged,
  cronJobMissing,
  cronRpc,
  listResponse,
  mountCronOwner,
  operatorHello,
  scheduledJob,
  settle,
  viewerProfile,
  waitFor,
} from "./testing/cron-fixture";

const offered = (overrides: Partial<CronJob> = {}) =>
  scheduledJob("weekly", {
    ownerProfileId: "alex",
    pendingOwnerProfileId: "sam",
    configRevision: "old",
    ...overrides,
  });

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("lets an owner edit their job but not another person's", async () => {
  const own = scheduledJob("own", { ownerProfileId: "alice" });
  const other = scheduledJob("other", { ownerProfileId: "bob", name: "Other job" });
  const request = cronRpc({
    "cron.list": () => listResponse([own, other]),
    "cron.get": (params) => ((params as { id: string }).id === "own" ? own : other),
    "users.list": () => ({
      profiles: ["alice", "bob"].map((id) => ({
        id,
        displayName: id,
        emails: [],
        createdAt: 1,
        updatedAt: 1,
      })),
    }),
  });
  const mounted = await mountCronOwner(request, "alice", 2, ["operator.admin"]);
  const manageable = () => [own, other].map((job) => mounted.view.canManageJob(job));
  expect(manageable()).toEqual([true, true]);
  mounted.gateway.publish({ hello: operatorHello(["operator.read", "operator.write"]) });
  expect(manageable()).toEqual([true, false]);
  expect(mounted.view.canCreate).toBe(false);
  mounted.gateway.publish({ selfUser: viewerProfile("bob") });
  expect(manageable()).toEqual([false, true]);
  mounted.gateway.publish({ selfUser: viewerProfile("alice") });
  await settle();

  mounted.page.selectJob(own, null, true);
  await settle();
  await waitFor(() =>
    expect(mounted.view.ownerOptions.map((option) => option.value)).toEqual(["alice", "bob"]),
  );
  mounted.page.actions.onFormChange({ name: "Edited by owner", ownerProfileId: "bob" });
  expect(mounted.view.form).toMatchObject({ name: "Edited by owner", ownerProfileId: "bob" });
  mounted.page.selectJob(other, null, true);
  await settle();
  mounted.page.actions.onFormChange({ name: "Unauthorized" });
  expect(mounted.view).toMatchObject({ canManage: false, form: { name: "Other job" } });
});

it("uses the viewer's own access for Shared owner jobs and requires write scope", async () => {
  const jobs = [
    scheduledJob("own", { ownerProfileId: SHARED_OWNER, canManage: true }),
    scheduledJob("other", { ownerProfileId: SHARED_OWNER, canManage: false }),
    scheduledJob("legacy", { ownerProfileId: SHARED_OWNER }),
  ];
  const mounted = await mountCronOwner(
    cronRpc({ "cron.list": () => listResponse(jobs) }),
    SHARED_OWNER,
    3,
  );
  expect(jobs.map((job) => mounted.view.canManageJob(job))).toEqual([true, false, false]);
  mounted.gateway.publish({ hello: operatorHello(["operator.read", "operator.cron"]) });
  expect(mounted.view.canManageJob(jobs[0]!)).toBe(false);
});

it("trusts the opened job's access over its list row at the same revision", async () => {
  const row = scheduledJob("own", {
    ownerProfileId: SHARED_OWNER,
    canManage: true,
    configRevision: "same",
  });
  let opened = row;
  const request = cronRpc({ "cron.list": () => listResponse([row]), "cron.get": () => opened });
  const mounted = await mountCronOwner(request, SHARED_OWNER, 1);
  mounted.page.selectJob(row);
  await settle();
  expect(mounted.view.canManageJob(mounted.view.jobs[0]!)).toBe(true);
  opened = { ...row, canManage: false };
  mounted.gateway.emit();
  await waitFor(() => expect(mounted.view.canManage).toBe(false));
  expect(mounted.view.jobs[0]?.canManage).toBe(true);
  expect(mounted.view.canManageJob(mounted.view.jobs[0]!)).toBe(false);
});

it("forgets the access of listed jobs until a new sign-in has read them again", async () => {
  const job = scheduledJob("own", { ownerProfileId: SHARED_OWNER, canManage: true });
  const next = Promise.withResolvers<ReturnType<typeof listResponse>>();
  let held = false;
  const request = cronRpc({ "cron.list": () => (held ? next.promise : listResponse([job])) });
  const mounted = await mountCronOwner(request, SHARED_OWNER, 1);
  const manageable = () => mounted.view.jobs.map((entry) => mounted.view.canManageJob(entry));
  expect(manageable()).toEqual([true]);
  held = true;
  mounted.gateway.publish({ hello: operatorHello(["operator.write"]) });
  expect(manageable()).toEqual([false]);
  next.resolve(listResponse([job]));
  await waitFor(() => expect(manageable()).toEqual([true]));
});

it("requires an administrator for jobs that run host commands", async () => {
  const job = scheduledJob("host", {
    ownerProfileId: "alice",
    payload: { kind: "command", argv: ["fixture"] },
  });
  const request = cronRpc({ "cron.list": () => listResponse([job]), "cron.get": () => job });
  const mounted = await mountCronOwner(request, "alice", 1);
  mounted.page.selectJob(job);
  await settle();
  mounted.page.actions.onRun(job);
  await settle();
  expect(callsFor(request, "cron.run")).toHaveLength(0);
  mounted.gateway.publish({ hello: operatorHello(["operator.admin"]) });
  mounted.page.actions.onRun(job);
  await waitFor(() => expect(callsFor(request, "cron.run")).toHaveLength(1));
});

it("lets the owner pause a host command, but not enable it", async () => {
  const job = scheduledJob("command", {
    ownerProfileId: "alex",
    configRevision: "initial",
    payload: { kind: "command", argv: ["fixture"] },
  });
  const paused = { ...job, enabled: false, configRevision: "paused" };
  let current: CronJob = job;
  const request = cronRpc({
    "cron.list": () => listResponse([current]),
    "cron.get": () => current,
    "cron.update": (params) => {
      const { patch } = params as { patch: { enabled: boolean } };
      current = patch.enabled ? job : paused;
      return current;
    },
  });
  const mounted = await mountCronOwner(request, "alex", 1);
  const updates = () =>
    callsFor(request, "cron.update").map(
      ([, params]) => (params as { patch: { enabled: boolean } }).patch.enabled,
    );
  mounted.page.selectJob(job);
  await settle();
  mounted.page.actions.onToggle(job, false);
  await waitFor(() => expect(mounted.view.editingJob?.enabled).toBe(false));
  await waitFor(() => expect(mounted.view.busy).toBe(false));
  mounted.page.actions.onToggle(paused, true);
  await settle();
  expect(updates()).toEqual([false]);
  mounted.gateway.publish({ hello: operatorHello(["operator.admin"]) });
  await settle();
  mounted.page.actions.onToggle(paused, true);
  await waitFor(() => expect(updates()).toEqual([false, true]));
});

it("tells the Shared owner apart from a person with the same name", async () => {
  const job = scheduledJob("shared", { ownerProfileId: SHARED_OWNER });
  const request = cronRpc({
    "cron.list": () => listResponse([job]),
    "users.list": () => ({
      profiles: ["alex", SHARED_OWNER].map((id) => ({
        id,
        displayName: "Alex Morgan",
        emails: [],
        createdAt: 1,
        updatedAt: 1,
      })),
    }),
  });
  const mounted = await mountCronOwner(request, "alex", 1, ["operator.admin"]);
  mounted.page.selectJob(job, null, true);
  await waitFor(() =>
    expect(mounted.view.ownerOptions).toEqual([
      { value: "alex", label: "Alex Morgan" },
      { value: SHARED_OWNER, label: "Alex Morgan · Shared owner" },
    ]),
  );
});

describe("settings sent by a save", () => {
  it.each([
    { kind: "on-exit", payload: "agentTurn", admin: false },
    { kind: "stream", payload: "agentTurn", admin: false },
    { kind: "on-exit", payload: "systemEvent", admin: false },
    { kind: "stream", payload: "systemEvent", admin: false },
    { kind: "on-exit", payload: "agentTurn", admin: true },
    { kind: "on-exit", payload: "systemEvent", admin: true },
  ])(
    "renames an active $kind $payload job without asking to activate it (admin: $admin)",
    async ({ kind, payload, admin }) => {
      const stream = kind === "stream";
      const job = scheduledJob("watch", {
        ownerProfileId: "alex",
        configRevision: "initial",
        ...(stream
          ? {
              schedule: { kind: "stream", command: ["fixture"] },
              streamExecutionHost: "gateway",
              state: { streamRestartExhausted: true },
            }
          : { schedule: { kind: "on-exit", command: "fixture" } }),
        ...(payload === "systemEvent"
          ? { sessionTarget: "main", payload: { kind: "systemEvent", text: "digest" } }
          : { payload: { kind: "agentTurn", message: "digest", toolsAllow: [] } }),
      });
      const saved: CronJob = {
        ...job,
        ...(admin ? { name: "Renamed" } : { displayName: "Renamed" }),
        configRevision: "saved",
      };
      let current = job;
      const request = cronRpc({
        "cron.list": () => listResponse([current]),
        "cron.get": () => current,
        "cron.update": () => {
          current = current === job ? saved : { ...job, configRevision: "cleared" };
          return current;
        },
      });
      const updates = () => callsFor(request, "cron.update").map(([, params]) => params);
      const mounted = await mountCronOwner(request, "alex", 1, [
        admin ? "operator.admin" : "operator.write",
      ]);
      const { onFormChange, onSubmit } = mounted.page.actions;
      mounted.page.selectJob(job, null, true);
      await settle();
      onFormChange({ name: "Renamed" });
      onSubmit();
      await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("saved"));
      await waitFor(() => expect(mounted.view.busy).toBe(false));
      const [first] = updates();
      expect(first).toHaveProperty(admin ? "patch.name" : "patch.displayName", "Renamed");
      for (const untouched of ["enabled", "payload", "delivery"]) {
        expect(first).not.toHaveProperty(`patch.${untouched}`);
      }
      mounted.page.selectJob(saved, null, true);
      expect(mounted.view.form.name).toBe("Renamed");
      if (admin) {
        return;
      }
      expect(first).not.toHaveProperty("patch.name");
      onFormChange({ name: stream ? job.name : "  " });
      if (stream) {
        mounted.gateway.publish({ hello: operatorHello(["operator.admin"]) });
        await settle();
      }
      onSubmit();
      await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("cleared"));
      expect(updates()[1]).toMatchObject({
        id: "watch",
        expectedConfigRevision: "saved",
        patch: { displayName: null },
      });
      expect(updates()[1]).not.toHaveProperty("patch.name");
      expect(mounted.view.form.name).toBe(job.name);
    },
  );

  it.each(["edited", "unchanged", "systemEvent"])(
    "holds only what changed beside a main-session offer (%s)",
    async (scenario) => {
      const job = scheduledJob("weekly", {
        ownerProfileId: "alex",
        sessionTarget: "main",
        configRevision: "initial",
        ...(scenario === "systemEvent"
          ? {
              payload: { kind: "systemEvent", text: "Check the report" },
              delivery: { mode: "none" },
              failureAlert: false,
            }
          : {}),
      });
      const request = cronRpc({
        "cron.list": () => listResponse([job]),
        "cron.get": () => job,
        "cron.update": () => ({ ...job, pendingOwnerProfileId: SHARED_OWNER }),
      });
      const mounted = await mountCronOwner(request, "alex", 1);
      mounted.page.selectJob(job, null, true);
      await settle();
      mounted.page.actions.onFormChange({
        ownerProfileId: SHARED_OWNER,
        ...(scenario === "edited" ? { payloadText: "Updated" } : {}),
      });
      mounted.page.actions.onSubmit();
      await waitFor(() => expect(callsFor(request, "cron.update")).toHaveLength(1));
      const update = callsFor(request, "cron.update")[0]?.[1];
      expect(update).toHaveProperty("patch.ownerProfileId", SHARED_OWNER);
      if (scenario === "edited") {
        expect(update).toHaveProperty("patch.payload.message", "Updated");
        return;
      }
      for (const untouched of ["delivery", "payload", "agentId"]) {
        expect(update).not.toHaveProperty(`patch.${untouched}`);
      }
      if (scenario === "systemEvent") {
        expect(update).toEqual({
          id: "weekly",
          expectedConfigRevision: "initial",
          patch: {
            ownerProfileId: SHARED_OWNER,
            name: job.name,
            description: "",
            failureAlert: false,
          },
        });
      }
    },
  );

  it("moves a paused job to the Shared owner without enabling it", async () => {
    const job = scheduledJob("weekly", {
      ownerProfileId: "alex",
      enabled: false,
      configRevision: "initial",
    });
    let current = job;
    const request = cronRpc({
      "cron.list": () => listResponse([current]),
      "cron.get": () => current,
      "cron.update": () => {
        current = { ...job, ownerProfileId: SHARED_OWNER, configRevision: "saved" };
        return current;
      },
    });
    const mounted = await mountCronOwner(request, SHARED_OWNER, 1, ["operator.admin"]);
    mounted.page.selectJob(job, null, true);
    await settle();
    mounted.page.actions.onFormChange({ ownerProfileId: SHARED_OWNER });
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(mounted.view.editingJob?.ownerProfileId).toBe(SHARED_OWNER));
    const updates = callsFor(request, "cron.update").map(([, params]) => params);
    expect(updates).toEqual([
      expect.objectContaining({
        expectedConfigRevision: "initial",
        patch: expect.objectContaining({
          ownerProfileId: SHARED_OWNER,
          payload: expect.objectContaining({ kind: "agentTurn", message: "digest" }),
        }),
      }),
    ]);
    expect(updates[0]).not.toHaveProperty("patch.enabled");
    expect(callsFor(request, "cron.run")).toHaveLength(0);
    expect(mounted.view.editingJob?.enabled).toBe(false);
    expect(mounted.view.onAcceptTransfer).toBeUndefined();
  });
});

describe("transfer offers", () => {
  it.each(["owner", "local", "member", "unavailable", "v2", "denied", "sender", "linked"])(
    "offers the right action to the %s viewer",
    async (kind) => {
      const serverDecides = kind === "v2" || kind === "denied";
      const job = offered({
        ownerProfileId: kind === "v2" ? undefined : "alex",
        pendingOwnerProfileId: SHARED_OWNER,
        configRevision: "offered",
        ...(serverDecides ? { canManage: true, canAcceptTransfer: kind === "v2" } : {}),
      });
      const request = cronRpc({
        "cron.list": () => listResponse([job]),
        "cron.get": () => job,
        "openclawId.status": () => {
          if (kind === "unavailable") {
            throw new Error("Unavailable");
          }
          return {
            channel: kind === "local" ? "local_operator" : "tunnel",
            owner: kind === "owner" || kind === "local",
            connection: { kind },
          };
        },
        "cron.update": () => ({ ...job, pendingOwnerProfileId: undefined }),
      });
      const sender = kind === "sender";
      const viewer = sender ? "alex" : kind === "linked" ? "sam" : SHARED_OWNER;
      const mounted = await mountCronOwner(request, viewer, 1, [
        sender ? "operator.write" : "operator.admin",
      ]);
      mounted.page.selectJob(job);
      await settle();
      expect(callsFor(request, "openclawId.status")).toHaveLength(
        serverDecides || sender || kind === "linked" ? 0 : 1,
      );
      expect(mounted.view.sharedOwnerVerificationUnavailable).toBe(kind === "unavailable");
      const accept = mounted.view.onAcceptTransfer;
      if (!(sender || kind === "owner" || kind === "v2")) {
        expect(accept).toBeUndefined();
        return;
      }
      accept?.(mounted.view.editingJob!);
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith("cron.update", {
          id: job.id,
          expectedConfigRevision: "offered",
          patch: { ownerProfileId: viewer },
        }),
      );
    },
  );

  it.each(["verified", "unavailable"])(
    "ignores a late %s answer after reconnecting as a local administrator",
    async (answer) => {
      const late = Promise.withResolvers<unknown>();
      const status = vi
        .fn<() => unknown>(() => ({
          channel: "local_operator",
          owner: true,
          connection: { kind: "local" },
        }))
        .mockReturnValueOnce(late.promise);
      const job = offered({ pendingOwnerProfileId: SHARED_OWNER });
      const request = cronRpc({
        "cron.list": () => listResponse([job]),
        "cron.get": () => job,
        "openclawId.status": status,
      });
      const mounted = await mountCronOwner(request, SHARED_OWNER, 1, ["operator.admin"]);
      mounted.page.selectJob(job);
      await waitFor(() => expect(status).toHaveBeenCalledOnce());
      mounted.gateway.publish({ phase: "reconnecting" });
      mounted.gateway.publish({ phase: "connected" });
      await waitFor(() => expect(status).toHaveBeenCalledTimes(2));
      if (answer === "verified") {
        late.resolve({ channel: "tunnel", owner: true, connection: { kind: "owner" } });
      } else {
        late.reject(new Error("Unavailable"));
      }
      await settle();
      expect(mounted.view.onAcceptTransfer).toBeUndefined();
      expect(mounted.view.sharedOwnerVerificationUnavailable).toBe(false);
    },
  );

  it.each(["alex", "sam"])("keeps %s's draft through a conflicting save", async (viewer) => {
    const original = offered();
    const latest = { ...original, name: "New settings", configRevision: "new" };
    let current = original;
    let unavailable = false;
    const request = cronRpc({
      "cron.list": () => listResponse([current]),
      "cron.get": () => {
        if (unavailable) {
          throw new Error("Unavailable");
        }
        return current;
      },
      "cron.update": () => {
        if (current === original) {
          current = latest;
          unavailable = viewer === "sam";
          throw cronJobChanged();
        }
        return { ...latest, pendingOwnerProfileId: undefined };
      },
    });
    const mounted = await mountCronOwner(request, viewer, 1, [
      viewer === "alex" ? "operator.write" : "operator.admin",
    ]);
    const { actions } = mounted.page;
    mounted.page.selectJob(original, null, true);
    await settle();
    actions.onFormChange({ name: "Local draft" });
    actions.onSubmit();
    const updates = () => callsFor(request, "cron.update");
    await waitFor(() => expect(updates()).toHaveLength(1));
    await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(0));
    expect(mounted.view).toMatchObject({
      form: { name: "Local draft" },
      editingJob: { configRevision: "old" },
      canSubmit: false,
    });
    expect(mounted.view.onAcceptTransfer).toBeUndefined();
    actions.onSubmit();
    await settle();
    expect(updates()).toHaveLength(1);
    if (unavailable) {
      expect(mounted.view.notice).toContain("retry loading");
      unavailable = false;
      actions.onCancelEdit();
    }
    await waitFor(() => expect(mounted.view.transferConflict?.configRevision).toBe("new"));
    expect(mounted.view.form.name).toBe("Local draft");
    actions.onCancelEdit();
    await waitFor(() => expect(mounted.view.form.name).toBe("New settings"));
    expect(mounted.cron.cronFormEdited).toBe(false);
    mounted.view.onAcceptTransfer?.(mounted.view.editingJob!);
    await waitFor(() => expect(updates()).toHaveLength(2));
    expect(updates()[1]?.[1]).toEqual({
      id: original.id,
      expectedConfigRevision: "new",
      patch: { ownerProfileId: viewer },
    });
  });

  it("keeps the draft of a removed offer readable until it is discarded", async () => {
    const job = offered();
    let missing = "";
    const request = cronRpc({
      "cron.list": () => listResponse(missing === job.id ? [] : [job]),
      "cron.get": () => {
        if (missing) {
          throw cronJobMissing(missing);
        }
        return job;
      },
    });
    const mounted = await mountCronOwner(request, "alex", 1);
    mounted.route("?job=weekly&tab=settings");
    await waitFor(() => expect(mounted.view.editingJob).not.toBeNull());
    await settle();
    mounted.page.actions.onFormChange({ name: "Keep my notes" });
    missing = "different";
    mounted.gateway.emit();
    await waitFor(() => expect(mounted.view.notice).toContain("retry loading"));
    missing = job.id;
    mounted.page.actions.onCancelEdit();
    await waitFor(() => expect(mounted.view.notice).toContain("return to Automations"));
    expect(mounted.view).toMatchObject({ canSubmit: false, form: { name: "Keep my notes" } });
    const reads = callsFor(request, "cron.get").length;
    mounted.page.actions.onCancelEdit();
    await settle();
    expect(mounted.search).toBe("");
    expect(mounted.view.mode).toBe("overview");
    expect(callsFor(request, "cron.get")).toHaveLength(reads);
    expect(callsFor(request, "cron.update")).toHaveLength(0);
  });

  it.each(["reconnect", "selection change"])(
    "ignores a late not-found answer after a %s",
    async (change) => {
      const job = offered();
      const other = scheduledJob("other", { ownerProfileId: "alex", configRevision: "second" });
      const late = Promise.withResolvers<CronJob>();
      let slow = false;
      let current = job;
      const request = cronRpc({
        "cron.list": () => listResponse([job, other]),
        "cron.get": () => (slow ? late.promise : current),
      });
      const mounted = await mountCronOwner(request, "alex", 2);
      mounted.page.selectJob(job, null, true);
      await settle();
      mounted.page.actions.onFormChange({ name: "Local draft" });
      slow = true;
      request.mockClear();
      mounted.gateway.emit();
      await waitFor(() => expect(request).toHaveBeenCalledWith("cron.get", { id: job.id }));
      slow = false;
      if (change === "reconnect") {
        current = { ...job, configRevision: "new", name: "Fresh" };
        mounted.gateway.publish({ phase: "stopped", hello: null });
        mounted.gateway.publish({
          phase: "connected",
          hello: operatorHello(["operator.write"]),
        });
        await waitFor(() => expect(mounted.view.transferConflict?.configRevision).toBe("new"));
      } else {
        current = other;
        mounted.page.selectJob(other, null, true);
        mounted.page.actions.onFormChange({ name: "Local draft" });
      }
      late.reject(cronJobMissing(job.id));
      await settle();
      expect(mounted.view.form.name).toBe("Local draft");
      expect(mounted.view.transferConflict?.configRevision).toBe(
        change === "reconnect" ? "new" : undefined,
      );
      mounted.page.actions.onCancelEdit();
      await settle();
      expect(mounted.view).toMatchObject({
        editingJob: { id: current.id },
        form: { name: current.name },
      });
      expect(mounted.cron.cronFormEdited).toBe(false);
      expect(callsFor(request, "cron.update")).toHaveLength(0);
    },
  );
});
