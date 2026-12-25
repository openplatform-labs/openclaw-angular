import type { CronJob } from "@ui/api/types.ts";
import {
  SHARED_OWNER,
  callsFor,
  cronRpc,
  listResponse,
  mountCronOwner,
  operatorHello,
  scheduledJob,
  settle,
  viewerProfile,
  waitFor,
} from "./testing/cron-fixture";

const verifiedOwner = () => ({ channel: "tunnel", owner: true, connection: { kind: "owner" } });
const scopesFor = (viewer: string) => [viewer === "alex" ? "operator.write" : "operator.admin"];
type Mounted = Awaited<ReturnType<typeof mountCronOwner>>;

/** Accepts or cancels the offer, as the button in the transfer notice does. */
function act(mounted: Mounted) {
  const { editingJob, onAcceptTransfer } = mounted.view;
  expect(onAcceptTransfer).toBeDefined();
  onAcceptTransfer?.(editingJob!);
}

const canAct = (mounted: Mounted) => mounted.view.onAcceptTransfer !== undefined;

function reconnect(mounted: Mounted, scopes: string[]) {
  mounted.gateway.publish({ phase: "stopped", hello: null });
  mounted.gateway.publish({ phase: "connected", hello: operatorHello(scopes) });
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it.each(["alex", "sam"])("follows a refreshed offer in clean settings for %s", async (viewer) => {
  const original = scheduledJob("weekly", { ownerProfileId: "alex", configRevision: "old" });
  let current: CronJob = original;
  const request = cronRpc({
    "cron.list": () => listResponse([current]),
    "cron.get": () => current,
    "cron.update": () => ({ ...current, pendingOwnerProfileId: undefined }),
  });
  const mounted = await mountCronOwner(request, viewer, 1, scopesFor(viewer));
  mounted.page.selectJob(original, null, true);
  await settle();
  expect(canAct(mounted)).toBe(false);
  for (const revision of ["offered", "revised"]) {
    current = {
      ...original,
      pendingOwnerProfileId: "sam",
      description: revision,
      configRevision: revision,
    };
    mounted.gateway.emit();
    await waitFor(() => expect(mounted.view.form.description).toBe(revision));
    expect(canAct(mounted)).toBe(true);
  }
  act(mounted);
  await waitFor(() =>
    expect(callsFor(request, "cron.update")).toEqual([
      [
        "cron.update",
        {
          id: "weekly",
          expectedConfigRevision: "revised",
          patch: { ownerProfileId: viewer },
        },
      ],
    ]),
  );
});

it("shows a paused or suspended job beside the kept transfer draft", async () => {
  const job = scheduledJob("weekly", {
    ownerProfileId: "alex",
    pendingOwnerProfileId: "sam",
    configRevision: "old",
  });
  let current: CronJob = job;
  const request = cronRpc({
    "cron.list": () => listResponse([current]),
    "cron.get": () => current,
  });
  const mounted = await mountCronOwner(request, "alex", 1);
  mounted.page.selectJob(job, null, true);
  await settle();
  mounted.page.actions.onFormChange({ name: "Local draft" });
  expect(mounted.view.transferConflict).toBeUndefined();
  for (const suspended of [false, true]) {
    const configRevision = suspended ? "suspended" : "paused";
    current = {
      ...job,
      enabled: false,
      configRevision,
      transferBlockedBySuspension: suspended || undefined,
    };
    mounted.gateway.emit();
    await waitFor(() =>
      expect(mounted.view.transferConflict).toMatchObject({ enabled: false, configRevision }),
    );
    expect(mounted.view.transferConflict?.transferBlockedBySuspension).toBe(suspended || undefined);
    expect(mounted.view.notice).toContain("discard your edits and review");
    expect(mounted.view).toMatchObject({
      canSubmit: false,
      editingJob: { configRevision: "old" },
      form: { name: "Local draft", enabled: true },
    });
    mounted.page.actions.onToggle(job, false);
    await settle();
  }
  expect(callsFor(request, "cron.update")).toHaveLength(0);
});

it("holds a transfer draft from the moment the connection drops until it is read again", async () => {
  const job = scheduledJob("weekly", {
    ownerProfileId: "alex",
    pendingOwnerProfileId: "sam",
    configRevision: "same",
  });
  const request = cronRpc({ "cron.list": () => listResponse([job]), "cron.get": () => job });
  const mounted = await mountCronOwner(request, "alex", 1);
  mounted.page.selectJob(job, null, true);
  await settle();
  mounted.page.actions.onFormChange({ name: "Local draft" });
  mounted.gateway.publish({ phase: "stopped", hello: null });
  expect(mounted.view.notice).toContain("retry loading");
  mounted.gateway.publish({ phase: "connected", hello: operatorHello(["operator.write"]) });
  expect(mounted.view.canSubmit).toBe(false);
  await waitFor(() => expect(mounted.view.transferConflict).toBeUndefined());
  expect(mounted.view).toMatchObject({ canSubmit: true, form: { name: "Local draft" } });
});

it("retires a changed transfer draft when a different job opens", async () => {
  const first = scheduledJob("first", { ownerProfileId: "alex", configRevision: "old" });
  const other = scheduledJob("other", {
    ownerProfileId: "alex",
    configRevision: "other",
    pendingOwnerProfileId: "sam",
  });
  let current = first;
  const request = cronRpc({
    "cron.list": () => listResponse([current, other]),
    "cron.get": () => current,
    "cron.update": () => ({ ...other, pendingOwnerProfileId: undefined }),
  });
  const mounted = await mountCronOwner(request, "alex", 2);
  mounted.page.selectJob(first, null, true);
  mounted.page.actions.onFormChange({ name: "Draft" });
  current = { ...first, pendingOwnerProfileId: "sam", configRevision: "changed" };
  mounted.gateway.emit();
  await waitFor(() => expect(mounted.view.transferConflict?.configRevision).toBe("changed"));
  current = other;
  mounted.page.selectJob(other, null, true);
  await settle();
  expect(mounted.view.transferConflict).toBeUndefined();
  act(mounted);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith("cron.update", {
      id: "other",
      expectedConfigRevision: "other",
      patch: { ownerProfileId: "alex" },
    }),
  );
});

describe("an offer blocked by a suspension", () => {
  const blockedOffer = (sender: boolean, owner: string, receiver: string) => {
    const offer = scheduledJob("weekly", {
      ownerProfileId: owner,
      pendingOwnerProfileId: receiver,
      enabled: false,
      reauthorizationRequired: true,
      configRevision: "paused",
      canManage: sender,
      ...(receiver === SHARED_OWNER ? { canAcceptTransfer: false } : {}),
    });
    const suspended: CronJob = {
      ...offer,
      transferBlockedBySuspension: true,
      configRevision: "suspended",
    };
    const restored: CronJob = {
      ...offer,
      reauthorizationRequired: undefined,
      configRevision: "restored",
    };
    return { offer, suspended, restored };
  };

  async function mountOffer(jobs: ReturnType<typeof blockedOffer>, viewer: string, admin = false) {
    const scopes = [admin ? "operator.admin" : "operator.write"];
    let current: CronJob = jobs.offer;
    let held: Promise<CronJob> | undefined;
    const request = cronRpc({
      "cron.list": () => listResponse([current]),
      "cron.get": () => held ?? current,
      "cron.update": () => ({ ...jobs.offer, pendingOwnerProfileId: undefined }),
    });
    const mounted = await mountCronOwner(request, viewer, 1, scopes);
    return {
      request,
      mounted,
      show(job: CronJob) {
        current = job;
        mounted.gateway.emit();
      },
      /** Reconnects with the job read still running, then finishes it with `job`. */
      async reconnectTo(job: CronJob) {
        const next = Promise.withResolvers<CronJob>();
        held = next.promise;
        reconnect(mounted, scopes);
        await settle();
        expect(canAct(mounted)).toBe(false);
        expect(callsFor(request, "cron.update")).toHaveLength(0);
        current = job;
        held = undefined;
        next.resolve(job);
      },
    };
  }

  it.each([
    { viewer: "sender", owner: "alex", receiver: "sam" },
    { viewer: "recipient", owner: "alex", receiver: "sam" },
    { viewer: "sender to Shared", owner: "alex", receiver: SHARED_OWNER },
    { viewer: "Shared sender", owner: SHARED_OWNER, receiver: "sam" },
    { viewer: "sender in settings", owner: "alex", receiver: "sam" },
  ])("waits for reauthorization for the $viewer", async ({ viewer, owner, receiver }) => {
    const sender = viewer !== "recipient";
    const id = sender ? owner : receiver;
    const jobs = blockedOffer(sender, owner, receiver);
    const { mounted, request, show, reconnectTo } = await mountOffer(jobs, id);
    mounted.page.selectJob(jobs.offer, null, viewer === "sender in settings" ? true : undefined);
    await waitFor(() => expect(canAct(mounted)).toBe(true));
    show(jobs.suspended);
    await waitFor(() => expect(canAct(mounted)).toBe(false));
    expect(mounted.view.editingJob).toMatchObject({
      configRevision: "suspended",
      pendingOwnerProfileId: receiver,
      transferBlockedBySuspension: true,
    });
    await reconnectTo(jobs.restored);
    await waitFor(() => expect(canAct(mounted)).toBe(true));
    act(mounted);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith("cron.update", {
        id: "weekly",
        expectedConfigRevision: "restored",
        patch: { ownerProfileId: id },
      }),
    );
  });

  it.each(["alex", "sam"])("keeps %s's draft through suspension and restore", async (viewer) => {
    const sender = viewer === "alex";
    const jobs = blockedOffer(sender, "alex", "sam");
    const { mounted, request, show, reconnectTo } = await mountOffer(jobs, viewer, !sender);
    const { actions } = mounted.page;
    const conflict = () => mounted.view.transferConflict;
    mounted.page.selectJob(jobs.offer, null, true);
    await settle();
    actions.onFormChange({ name: "Draft" });
    show(jobs.suspended);
    await waitFor(() => expect(conflict()?.transferBlockedBySuspension).toBe(true));
    expect(canAct(mounted)).toBe(false);
    await reconnectTo(jobs.restored);
    await waitFor(() => expect(conflict()?.configRevision).toBe("restored"));
    expect(mounted.view.canSubmit).toBe(false);
    expect(canAct(mounted)).toBe(false);
    actions.onSubmit();
    show({ ...jobs.restored, pendingOwnerProfileId: undefined });
    await waitFor(() => expect(conflict()?.pendingOwnerProfileId).toBeUndefined());
    expect(mounted.view).toMatchObject({
      form: { name: "Draft" },
      editingJob: { configRevision: "paused" },
    });
    expect(mounted.cron.cronFormEdited).toBe(true);
    expect(callsFor(request, "cron.update")).toHaveLength(0);
    show(jobs.restored);
    await waitFor(() => expect(conflict()?.pendingOwnerProfileId).toBe("sam"));
    actions.onCancelEdit();
    await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("restored"));
    act(mounted);
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith("cron.update", {
        id: "weekly",
        expectedConfigRevision: "restored",
        patch: { ownerProfileId: viewer },
      }),
    );
  });
});

describe("Shared owner offers", () => {
  it("waits for a full read of a saved offer before allowing acceptance", async () => {
    const job = scheduledJob("weekly", { ownerProfileId: "alex", configRevision: "before" });
    const saved = { ...job, pendingOwnerProfileId: SHARED_OWNER, configRevision: "saved" };
    let current: CronJob = job;
    let failed = false;
    const read = <T>(value: () => T) => {
      if (failed) {
        throw new Error("Unavailable");
      }
      return value();
    };
    const request = cronRpc({
      "cron.list": () => read(() => listResponse([current])),
      "cron.get": () => read(() => current),
      "cron.update": () => {
        failed = true;
        return saved;
      },
      "openclawId.status": verifiedOwner,
    });
    const mounted = await mountCronOwner(request, SHARED_OWNER, 1, ["operator.admin"]);
    mounted.page.selectJob(job, null, true);
    await settle();
    mounted.page.actions.onFormChange({ ownerProfileId: SHARED_OWNER });
    mounted.page.actions.onSubmit();
    await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("saved"));
    await settle();
    expect(canAct(mounted)).toBe(false);
    expect(callsFor(request, "openclawId.status")).toHaveLength(0);
    failed = false;
    current = { ...saved, canAcceptTransfer: true };
    mounted.gateway.emit();
    await waitFor(() => expect(canAct(mounted)).toBe(true));
    failed = true;
    mounted.gateway.emit();
    await waitFor(() => expect(canAct(mounted)).toBe(false));
    expect(callsFor(request, "cron.update")).toHaveLength(1);
  });

  it("follows eligibility at the same revision and retires it on reconnect", async () => {
    const offer = scheduledJob("weekly", {
      ownerProfileId: "alex",
      pendingOwnerProfileId: SHARED_OWNER,
      configRevision: "offered",
      canManage: true,
      canAcceptTransfer: true,
    });
    const refused = { ...offer, canAcceptTransfer: false };
    let current = offer;
    let held: Promise<CronJob> | undefined;
    const request = cronRpc({
      "cron.list": () => listResponse([current]),
      "cron.get": () => held ?? current,
      "openclawId.status": verifiedOwner,
    });
    const mounted = await mountCronOwner(request, SHARED_OWNER, 1, ["operator.admin"]);
    mounted.page.selectJob(offer);
    await waitFor(() => expect(canAct(mounted)).toBe(true));
    for (const next of [refused, offer]) {
      current = next;
      mounted.gateway.emit();
      await waitFor(() => expect(canAct(mounted)).toBe(next.canAcceptTransfer));
    }
    const read = Promise.withResolvers<CronJob>();
    held = read.promise;
    current = refused;
    reconnect(mounted, ["operator.admin"]);
    await settle();
    expect(canAct(mounted)).toBe(false);
    read.resolve(refused);
    await settle();
    expect(canAct(mounted)).toBe(false);
    expect(callsFor(request, "cron.update")).toHaveLength(0);
  });

  it.each(["refresh", "selection"])("retries a failed verification on %s", async (action) => {
    const first = scheduledJob("weekly", {
      ownerProfileId: "alex",
      pendingOwnerProfileId: SHARED_OWNER,
      configRevision: "offered",
    });
    const second = { ...first, id: "daily" };
    const status = vi
      .fn(async () => verifiedOwner())
      .mockRejectedValueOnce(new Error("Unavailable"));
    const request = cronRpc({
      "cron.list": () => listResponse([first, second]),
      "cron.get": () => first,
      "openclawId.status": status,
    });
    const mounted = await mountCronOwner(request, SHARED_OWNER, 2, ["operator.admin"]);
    mounted.page.selectJob(first);
    await waitFor(() => expect(mounted.view.sharedOwnerVerificationUnavailable).toBe(true));
    mounted.page.publish();
    await settle();
    expect(canAct(mounted)).toBe(false);
    expect(status).toHaveBeenCalledOnce();
    if (action === "refresh") {
      mounted.gateway.emit();
    } else {
      mounted.page.selectJob(second);
    }
    await waitFor(() => expect(canAct(mounted)).toBe(true));
    expect(mounted.view.sharedOwnerVerificationUnavailable).toBe(false);
    expect(status).toHaveBeenCalledTimes(2);
  });
});

it.each(["alex", SHARED_OWNER, "sam"])(
  "protects a draft before %s acts on a newly arrived offer",
  async (viewer) => {
    const job = scheduledJob("weekly", { ownerProfileId: "alex", configRevision: "same" });
    const sender = viewer === "alex";
    const offer = { ...job, pendingOwnerProfileId: sender ? SHARED_OWNER : viewer };
    let current: CronJob = job;
    const request = cronRpc({
      "cron.list": () => listResponse([current]),
      "cron.get": () => current,
      "cron.update": () => {
        current = { ...job, ownerProfileId: viewer, configRevision: sender ? "same" : "accepted" };
        return current;
      },
      "openclawId.status": verifiedOwner,
    });
    const mounted = await mountCronOwner(request, viewer, 1, scopesFor(viewer));
    const show = async (next: CronJob) => {
      current = next;
      mounted.gateway.emit();
      await waitFor(() => expect(canAct(mounted)).toBe(next === offer));
      expect(mounted.view.form.name).toBe("Draft");
    };
    mounted.page.selectJob(job, null, true);
    await settle();
    mounted.page.actions.onFormChange({ name: "Draft" });
    await show(offer);
    act(mounted);
    await settle();
    expect(callsFor(request, "cron.update")).toHaveLength(0);
    expect(mounted.view).toMatchObject({
      notice: expect.stringContaining("Save or discard"),
      form: { name: "Draft" },
    });
    expect(mounted.cron.cronFormEdited).toBe(true);
    await show(job);
    await show(offer);
    mounted.page.actions.onCancelEdit();
    await settle();
    act(mounted);
    await waitFor(() => expect(canAct(mounted)).toBe(false));
    await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(0));
    expect(callsFor(request, "cron.update").map(([, params]) => params)).toEqual([
      { id: "weekly", expectedConfigRevision: "same", patch: { ownerProfileId: viewer } },
    ]);
    expect(mounted.view.form).toMatchObject({ name: job.name, ownerProfileId: viewer });
    expect(mounted.cron.cronFormEdited).toBe(false);
  },
);

it.each(["accept", "cancel", "reopen", "navigate", "access loss"])(
  "keeps the open editor when a pending transfer settles after a change (%s)",
  async (scenario) => {
    const job = scheduledJob("weekly", {
      ownerProfileId: "alex",
      pendingOwnerProfileId: SHARED_OWNER,
      configRevision: "original",
    });
    const other = scheduledJob("other", { ownerProfileId: SHARED_OWNER, configRevision: "other" });
    const pending = Promise.withResolvers<CronJob>();
    let current: CronJob = job;
    const request = cronRpc({
      "cron.list": () => listResponse([current, other]),
      "cron.get": () => (scenario === "navigate" ? other : current),
      "cron.update": () => pending.promise,
      "openclawId.status": verifiedOwner,
    });
    const cancel = scenario === "cancel";
    const viewer = cancel ? "alex" : SHARED_OWNER;
    const mounted = await mountCronOwner(request, viewer, 2, scopesFor(viewer));
    const { actions } = mounted.page;
    mounted.page.selectJob(job, null, true);
    await waitFor(() => expect(canAct(mounted)).toBe(true));
    act(mounted);
    await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(1));
    if (scenario === "reopen" || scenario === "navigate") {
      actions.onClosePanel();
      mounted.page.selectJob(
        scenario === "navigate" ? other : { ...job, name: "New revision", configRevision: "newer" },
        null,
        true,
      );
    }
    if (scenario !== "reopen") {
      actions.onFormChange({ name: "Late draft" });
    }
    if (scenario === "access loss") {
      mounted.gateway.publish({ hello: operatorHello(["operator.read"]) });
    }
    const { id, configRevision, ownerProfileId } = mounted.view.editingJob!;
    current = {
      ...job,
      pendingOwnerProfileId: undefined,
      ownerProfileId: viewer,
      configRevision: cancel ? "original" : "accepted",
    };
    pending.resolve(current);
    await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(0));
    await settle();
    expect(mounted.view).toMatchObject({
      editingJob: { id, configRevision, ownerProfileId },
      form: { name: scenario === "reopen" ? "New revision" : "Late draft", ownerProfileId },
    });
    expect(mounted.cron.cronFormEdited).toBe(scenario !== "reopen");
    expect(callsFor(request, "cron.update")).toHaveLength(1);
    if (scenario === "accept" || cancel) {
      expect(canAct(mounted)).toBe(false);
    }
    if (scenario === "accept") {
      expect(mounted.view.notice).toContain("Your edits are still here");
    }
  },
);

it.each(["off-page", "denied", "missing", "viewer changed"])(
  "reads ownership again after pausing (%s)",
  async (scenario) => {
    const job = scheduledJob("weekly", {
      ownerProfileId: SHARED_OWNER,
      canManage: true,
      configRevision: "initial",
    });
    const updated = scheduledJob("weekly", {
      ownerProfileId: SHARED_OWNER,
      enabled: false,
      configRevision: "paused",
    });
    const late = Promise.withResolvers<CronJob>();
    let paused = false;
    let other = false;
    const readUpdated = () => {
      if (other || scenario === "missing") {
        return updated;
      }
      return scenario === "viewer changed"
        ? late.promise
        : { ...updated, canManage: scenario === "off-page" };
    };
    const request = cronRpc({
      "cron.list": () => {
        if (!paused) {
          return listResponse([job]);
        }
        return listResponse(
          scenario === "off-page" || other ? [] : [{ ...updated, canManage: true }],
        );
      },
      "cron.get": () => (paused ? readUpdated() : job),
      "cron.update": () => {
        paused = true;
        return updated;
      },
    });
    const mounted = await mountCronOwner(request, SHARED_OWNER, 1);
    mounted.page.selectJob(job);
    await settle();
    expect(mounted.view.canManage).toBe(true);
    mounted.page.actions.onToggle(job, false);
    await waitFor(() => expect(mounted.view.editingJob?.configRevision).toBe("paused"));
    if (scenario === "viewer changed") {
      other = true;
      mounted.gateway.publish({ selfUser: viewerProfile("alex") });
      late.resolve({ ...updated, canManage: true });
    }
    await waitFor(() => expect(mounted.cron.cronMutations.size).toBe(0));
    await settle();
    expect(mounted.view.canManage).toBe(scenario === "off-page");
  },
);
