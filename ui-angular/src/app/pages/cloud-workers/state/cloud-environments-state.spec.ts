import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  gatewayClient,
  gatewayHello,
  mockDocumentVisibility,
} from "../../../core/adapters/testing/gateway-fixture";
import {
  APP,
  build,
  BUILD_METHODS,
  createEnvironmentServer,
  localSnapshots,
  mountEnvironments,
  mountRebuildable,
  READ_METHODS,
  shownSnapshot,
} from "./testing/cloud-environments-fixture";
import {
  machineProfile,
  mountToasts,
  settle,
  startRefusal,
  waitFor,
} from "./testing/cloud-workers-fixture";

type Mounted = Awaited<ReturnType<typeof mountEnvironments>>;

const actions = (page: Mounted, image = shownSnapshot(page)) =>
  page.state.snapshotActions(image).map(({ label, disabled }) => ({ label, disabled }));
const messages = (toasts: ReturnType<typeof mountToasts>) =>
  toasts.toasts.map(({ options }) => String(options.message));

afterEach(() => vi.useRealTimers());

describe("reading", () => {
  it("shows the inventory first and calls snapshots missing only once they were read", async () => {
    const inventory = Promise.withResolvers<unknown>();
    const images = Promise.withResolvers<unknown>();
    const server = createEnvironmentServer();
    server.answer("environments.list", () => inventory.promise);
    server.answer("crabbox.images.list", () => images.promise);
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(server.calls("environments.list")).toHaveLength(1));
    expect(state.loading()).toBe(true);
    inventory.resolve({ environments: [build("failed")] });
    await waitFor(() => expect(state.repositories()).toMatchObject([{ key: APP }]));
    expect(state.loading()).toBe(false);
    expect(state.snapshotsKnown()).toBe(false);
    expect(state.repositories()).toMatchObject([
      { state: "attention", stateLabel: "Needs attention" },
    ]);
    expect(state.rebuild()).toMatchObject({ disabled: true, reason: null });
    images.resolve({ ...localSnapshots(), images: [] });
    await waitFor(() => expect(state.snapshotsKnown()).toBe(true));
    expect(state.rebuild().reason).not.toBeNull();
  });

  it("does not call a repository cold after a failed read, but after an empty one", async () => {
    const server = createEnvironmentServer({
      cloudWorkers: { projectProfiles: { [APP]: "linux-build" } },
    });
    server.answer("crabbox.images.list", () => Promise.reject(new Error("Snapshots unavailable")));
    const { state, reconnect } = await mountEnvironments(server);
    await waitFor(() => expect(state.error()).toBe("Snapshots unavailable"));
    expect(state.repositories()).toMatchObject([{ key: APP, state: null }]);
    server.answer("crabbox.images.list", () => ({ ...localSnapshots(), images: [] }));
    reconnect();
    await waitFor(() => expect(state.repositories()).toMatchObject([{ state: "coldOnly" }]));
    expect(state.error()).toBeNull();
  });

  it.each(["empty", "failed"])("ends the first load with an %s inventory", async (outcome) => {
    const server = createEnvironmentServer();
    server.world.snapshots = { images: [], profiles: [], legacyLeases: [] };
    if (outcome === "failed") {
      server.answer("environments.list", () => Promise.reject(new Error("Synthetic failure")));
    }
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.loading()).toBe(false));
    await waitFor(() => expect(state.refreshing()).toBe(false));
    expect(state.empty()).toBe(outcome === "empty");
    expect(state.error()).toBe(outcome === "failed" ? "Synthetic failure" : null);
  });

  it("does not ask for snapshots that are not advertised", async () => {
    const server = createEnvironmentServer({
      cloudWorkers: { projectProfiles: { [APP]: "linux" } },
    });
    const { state } = await mountEnvironments(server, ["environments.list"]);
    await waitFor(() => expect(state.repositories()).toMatchObject([{ state: "coldOnly" }]));
    await waitFor(() => expect(state.refreshing()).toBe(false));
    expect(server.calls("crabbox.images.list")).toEqual([]);
    expect(state.rebuild().disabled).toBe(true);
  });

  it("asks for an admin instead of reading, and drops everything when access is lost", async () => {
    const page = await mountRebuildable();
    const { state, server, source } = page;
    expect(state.adminRequired()).toBe(false);
    const reads = server.calls("environments.list").length;
    source.publish({ hello: gatewayHello(BUILD_METHODS, ["operator.read"]) });
    await settle();
    expect(state.adminRequired()).toBe(true);
    expect(state.visible()).toBe(false);
    expect(state.current()).toBeNull();
    expect(server.calls("environments.list")).toHaveLength(reads);
  });

  it.each(["environments.list", "crabbox.images.list"])(
    "drops a pending %s answer when admin access is revoked on the same client",
    async (method) => {
      const server = createEnvironmentServer();
      server.world.environments = [build()];
      const pending = Promise.withResolvers<unknown>();
      server.answer(method, () => pending.promise);
      const { state, source } = await mountEnvironments(server);
      await waitFor(() => expect(server.calls(method)).toHaveLength(1));
      source.publish({ hello: gatewayHello(BUILD_METHODS, ["operator.read"]) });
      pending.resolve(
        method === "environments.list" ? { environments: [build()] } : localSnapshots(),
      );
      await settle();
      expect(state.repositories()).toEqual([]);
      expect(state.machineImages()).toEqual([]);
      server.answer(method, () => undefined);
      source.publish({ hello: gatewayHello(BUILD_METHODS) });
      globalThis.dispatchEvent(new Event("focus"));
      await waitFor(() => expect(state.current()?.images).toHaveLength(1));
    },
  );

  it("runs one read at a time and once more for the calls that came meanwhile", async () => {
    const pending = [1, 2, 3].map(() => Promise.withResolvers<unknown>());
    const inventory = { environments: [] };
    const page = await mountRebuildable();
    const { state, server, source, reconnect } = page;
    let reads = 0;
    server.answer("environments.list", () => pending[reads++]?.promise ?? inventory);
    const flicker = () => {
      const without = BUILD_METHODS.filter((method) => method !== "crabbox.images.list");
      source.publish({ hello: gatewayHello(without) });
      source.publish({ hello: gatewayHello(BUILD_METHODS) });
    };
    flicker();
    await waitFor(() => expect(reads).toBe(1));
    flicker();
    await settle();
    expect(reads).toBe(1);
    expect(state.rebuild()).toMatchObject({ disabled: false, waiting: true });
    pending[0]?.resolve(inventory);
    await waitFor(() => expect(reads).toBe(2));
    reconnect();
    await waitFor(() => expect(reads).toBe(3));
    pending[1]?.reject(new Error("Retired failure"));
    await settle();
    expect(state.error()).toBeNull();
    expect(state.refreshing()).toBe(true);
    pending[2]?.resolve(inventory);
    await waitFor(() => expect(state.refreshing()).toBe(false));
    expect(state.error()).toBeNull();
  });

  it("keeps what it shows through a disconnect, and drops it for another client", async () => {
    const page = await mountRebuildable();
    const { state, source, server } = page;
    source.publish({ phase: "connecting", hello: null });
    await settle();
    expect(state.visible()).toBe(true);
    expect(state.current()?.label).toBe(APP);
    expect(state.rebuild().disabled).toBe(true);
    const replacement = Promise.withResolvers<unknown>();
    server.answer("environments.list", () => replacement.promise);
    source.publish({
      client: gatewayClient(server.request),
      phase: "connected",
      hello: gatewayHello(BUILD_METHODS),
    });
    await settle();
    expect(state.current()).toBeNull();
    replacement.resolve({ environments: [] });
    await waitFor(() => expect(state.current()?.label).toBe(APP));
  });

  it("polls while a build runs and stops afterwards", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const server = createEnvironmentServer();
    server.world.environments = [build()];
    server.world.snapshots = { ...localSnapshots(), images: [] };
    const { state } = await mountEnvironments(server);
    await vi.advanceTimersByTimeAsync(0);
    expect(state.repositories()).toMatchObject([{ state: "building" }]);
    server.world.environments = [build("ready")];
    server.world.snapshots = localSnapshots();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(state.repositories()).toMatchObject([{ state: "ready", readyAt: expect.any(Number) }]);
    server.world.environments = [];
    await vi.advanceTimersByTimeAsync(10_000);
    const reads = server.calls("environments.list").length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(server.calls("environments.list")).toHaveLength(reads);
  });

  it("does not read while the document is hidden, and catches up when it is shown", async () => {
    const show = mockDocumentVisibility("hidden");
    const { state, server } = await mountEnvironments();
    await settle();
    expect(server.calls("environments.list")).toEqual([]);
    show("visible");
    await waitFor(() => expect(state.current()?.label).toBe(APP));
  });

  it("stops with its page", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const server = createEnvironmentServer();
    server.world.environments = [build()];
    const { destroy, source } = await mountEnvironments(server);
    await vi.advanceTimersByTimeAsync(0);
    const reads = server.calls("environments.list").length;
    expect(reads).toBeGreaterThan(0);
    destroy();
    await vi.advanceTimersByTimeAsync(30_000);
    globalThis.dispatchEvent(new Event("focus"));
    expect(server.calls("environments.list")).toHaveLength(reads);
    expect(source.listeners.size).toBe(1);
  });
});

describe("repositories", () => {
  it("combines defaults, snapshots and builds, and shows the first until one is chosen", async () => {
    const server = createEnvironmentServer({
      cloudWorkers: {
        projectProfiles: { [APP]: "linux-build", "github.com/acme/cold": "linux-build" },
      },
    });
    const [image] = localSnapshots().images;
    server.world.snapshots = localSnapshots();
    server.world.snapshots.images.push(
      {
        profileKey: "paused",
        projectLabel: "github.com/acme/paused",
        state: "no-image",
        held: false,
        allocationCount: 0,
        capture: { selector: "capture-uncertain", phase: "uncertain", stale: false },
      },
      { ...image!, profileKey: "arm", profileId: "arm-build", checkpointId: "old", createdAtMs: 1 },
    );
    server.world.environments = [
      build("ready", { id: "ready", details: { project: { label: "github.com/acme/ready" } } }),
      build(),
    ];
    const page = await mountEnvironments(server);
    const { state } = page;
    await waitFor(() => expect(state.snapshotsKnown()).toBe(true));
    expect(state.repositories().map(({ label, stateLabel }) => [label, stateLabel])).toEqual([
      [APP, "Building"],
      ["github.com/acme/cold", "Cold only"],
      ["github.com/acme/paused", "Needs attention"],
      ["github.com/acme/ready", "Ready"],
    ]);
    expect(state.current()).toMatchObject({
      label: APP,
      machineFacts: "aws · standard · linux",
      images: [{ profileId: "linux-build" }, { profileId: "arm-build" }],
      builds: [{ action: { dismiss: false } }],
    });
    state.select("github.com/acme/paused");
    expect(state.current()?.label).toBe("github.com/acme/paused");
    expect(state.rebuild().disabled).toBe(true);
    server.world.snapshots = localSnapshots();
    globalThis.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(state.missing()).toBe("github.com/acme/paused"));
    expect(state.current()).toBeNull();
  });

  it("describes the recorded setup of the newest snapshot", async () => {
    const server = createEnvironmentServer();
    const phaseDurationsMs = { inspection: 100, onCreate: 1200, preparedManifest: 8400 };
    server.world.snapshots = localSnapshots({
      recipePreparationAtMs: 1000,
      recipePreparation: {
        source: "devcontainer",
        phaseDurationsMs,
        failure: { reason: "Dependency installation failed" },
      },
    });
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.current()?.setup.source).toBe("devcontainer"));
    const phases = state.current()?.setup.phases ?? [];
    expect(phases.map(({ name, longest }) => [name, longest])).toEqual([
      ["inspection", false],
      ["onCreate", false],
      ["preparedManifest", true],
    ]);
    expect(phases[0]?.label).toBe("Inspect retained workspace");
    expect(state.repositories()).toMatchObject([{ state: "attention" }]);
  });

  it("reports devices the gateway could not read", async () => {
    const server = createEnvironmentServer();
    const unreadable = { id: "broken", type: "worker", status: "error" };
    server.world.environments = [unreadable, build()];
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.unreadable()).toEqual([unreadable]));
  });
});

describe("rebuilding", () => {
  const params = { profileId: "linux-build", projectPath: "/projects/app" };

  it("starts one build and reads again", async () => {
    const page = await mountRebuildable();
    const { state, server } = page;
    const pending = Promise.withResolvers<unknown>();
    server.answer("environments.prepare", () => pending.promise);
    const reads = server.calls("environments.list").length;
    const first = state.rebuildCurrent();
    void state.rebuildCurrent();
    expect(state.rebuild().disabled).toBe(true);
    expect(server.calls("environments.prepare")).toEqual([params]);
    expect(actions(page).every(({ disabled }) => disabled)).toBe(true);
    pending.resolve({ reused: false });
    await first;
    expect(server.calls("environments.list")).toHaveLength(reads + 1);
    expect(state.notice()).toContain("Build started");
    await waitFor(() => expect(state.rebuild().disabled).toBe(false));
  });

  it("lets go of a build that was running when the connection dropped", async () => {
    const { state, server, reconnect } = await mountRebuildable();
    const pending = Promise.withResolvers<unknown>();
    server.answer("environments.prepare", () => pending.promise);
    const started = state.rebuildCurrent();
    reconnect();
    await waitFor(() => expect(state.rebuild()).toMatchObject({ disabled: false, waiting: false }));
    pending.reject(new Error("Earlier failure"));
    await started;
    expect(state.error()).toBeNull();
    expect(state.notice()).toBeNull();
  });

  it.each([
    ["invalid_project", "check the repository’s root folder"],
    ["capacity", "The cloud device pool has no room for this build"],
  ])("explains a refusal because of %s", async (code, message) => {
    const { state, server } = await mountRebuildable();
    server.answer("environments.prepare", () => {
      throw new GatewayRequestError({ code: "INVALID_REQUEST", message: "x", details: { code } });
    });
    await state.rebuildCurrent();
    await waitFor(() => expect(state.error()).toContain(message));
    expect(state.notice()).toBeNull();
    expect(state.rebuild().disabled).toBe(false);
  });

  it("only announces a build the gateway did not begin", async () => {
    const toasts = mountToasts();
    const { state, server } = await mountRebuildable();
    server.answer("environments.prepare", () => {
      throw startRefusal();
    });
    await state.rebuildCurrent();
    expect(messages(toasts)).toEqual(["Synthetic request did not start"]);
    expect(state.error()).toBeNull();
    server.answer("environments.prepare", () => {
      throw new GatewayRequestError({
        code: "UNAVAILABLE",
        retryable: true,
        details: { reason: "request-start-timeout" },
        message: "Local lookalike",
      });
    });
    await state.rebuildCurrent();
    await waitFor(() => expect(state.error()).toBe("Local lookalike"));
    expect(messages(toasts)).toHaveLength(1);
  });
});

describe("builds", () => {
  it.each([
    ["provisioning", "Cancel", true],
    ["failed", "Dismiss", false],
  ])("ends a %s build after a confirmation", async (buildState, label, danger) => {
    const server = createEnvironmentServer();
    server.world.environments = [build(buildState, { details: null })];
    const { state, confirm } = await mountEnvironments(server);
    await waitFor(() => expect(state.machineBuilds()).toHaveLength(1));
    const [row] = state.machineBuilds();
    expect(row).toMatchObject({ label: "linux-build", action: { label } });
    confirm.mockResolvedValueOnce(false);
    await state.endBuild(row!.environment);
    expect(server.calls("environments.destroy")).toEqual([]);
    await state.endBuild(row!.environment);
    expect(confirm.mock.lastCall?.[0]).toMatchObject({ details: "build-app", danger });
    expect(server.calls("environments.destroy")).toEqual([{ environmentId: "build-app" }]);
    // The gateway still lists it; only a dismissed build stays away.
    await waitFor(() => expect(state.refreshing()).toBe(false));
    expect(state.machineBuilds()).toHaveLength(buildState === "failed" ? 0 : 1);
  });

  it("removes a dismissed build even when reading again fails", async () => {
    const server = createEnvironmentServer();
    server.world.environments = [build("failed", { details: null, error: "Cleanup failed" })];
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.machineBuilds()).toMatchObject([{ error: "Cleanup failed" }]));
    server.answer("environments.list", () => Promise.reject(new Error("Inventory unavailable")));
    await state.endBuild(state.machineBuilds()[0]!.environment);
    await waitFor(() => expect(state.error()).toBe("Inventory unavailable"));
    expect(state.machineBuilds()).toEqual([]);
  });

  it("shows only the outcome of the newest read or operation", async () => {
    const server = createEnvironmentServer();
    server.world.environments = [build("provisioning", { details: null })];
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.machineBuilds()).toHaveLength(1));
    await waitFor(() => expect(state.refreshing()).toBe(false));
    const pending = Promise.withResolvers<unknown>();
    server.answer("environments.destroy", () => pending.promise);
    const ending = state.endBuild(state.machineBuilds()[0]!.environment);
    await waitFor(() => expect(state.destroying()).toBe(true));
    const reads = server.calls("environments.list").length;
    globalThis.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(server.calls("environments.list")).toHaveLength(reads + 1));
    pending.reject(new Error("Earlier failure"));
    await ending;
    expect(state.destroying()).toBe(false);
    expect(state.error()).toBeNull();
  });

  it("offers nothing for an orphaned build or without the method", async () => {
    const server = createEnvironmentServer();
    server.world.environments = [build("orphaned", { details: null })];
    const { state, source } = await mountEnvironments(server);
    await waitFor(() => expect(state.machineBuilds()).toMatchObject([{ action: null }]));
    server.world.environments = [build("provisioning", { details: null })];
    source.publish({ hello: gatewayHello(READ_METHODS) });
    globalThis.dispatchEvent(new Event("focus"));
    await waitFor(() =>
      expect(state.machineBuilds()).toMatchObject([
        { environment: { worker: { state: "provisioning" } }, action: null },
      ]),
    );
  });
});

describe("snapshots", () => {
  const previous = { checkpointId: "image-app-previous", createdAtMs: 1 };

  it.each([
    ["pin", "Unpin", "Pin previous", "image-app"],
    ["pinPrevious", "Unpin previous", "Pin", "image-app-previous"],
  ] as const)("shows the result of %s before it is confirmed", async (...test) => {
    const [action, inverse, sibling, checkpointId] = test;
    const toasts = mountToasts();
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({ previous });
    const pending = Promise.withResolvers<unknown>();
    server.answer("crabbox.images.pin", () => pending.promise);
    const page = await mountRebuildable(server);
    const pinning = page.state.runSnapshotAction(shownSnapshot(page), action);
    void page.state.runSnapshotAction(shownSnapshot(page), action);
    expect(server.calls("crabbox.images.pin")).toEqual([{ checkpointId, pinned: true }]);
    expect(actions(page)).toEqual(
      expect.arrayContaining([
        { label: inverse, disabled: true },
        { label: sibling, disabled: true },
        { label: "Delete", disabled: true },
      ]),
    );
    pending.reject(new Error("Pin was refused"));
    await pinning;
    expect(messages(toasts)).toEqual(["Pin was refused"]);
    expect(actions(page)).not.toContainEqual({ label: inverse, disabled: false });
    expect(actions(page)).toContainEqual({ label: sibling, disabled: false });
    expect(page.state.error()).toBeNull();
  });

  it("keeps a confirmed pin when reading again fails, and over an answer from before", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({ previous });
    const page = await mountRebuildable(server);
    const { state } = page;
    const image = shownSnapshot(page);
    const receipt = { ...image, previous: { ...previous, pinned: { atMs: 10 } } };
    const pin = Promise.withResolvers<unknown>();
    server.answer("crabbox.images.pin", () => pin.promise);
    const pinning = state.runSnapshotAction(image, "pinPrevious");
    const before = Promise.withResolvers<unknown>();
    server.answer("crabbox.images.list", () => before.promise);
    const reads = server.calls("crabbox.images.list").length;
    globalThis.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(server.calls("crabbox.images.list")).toHaveLength(reads + 1));
    pin.resolve(receipt);
    await pinning;
    const inventory = Promise.withResolvers<unknown>();
    server.answer("environments.list", () => inventory.promise);
    before.resolve(localSnapshots({ previous }));
    await waitFor(() => expect(state.current()?.images[0]?.previous?.pinned).toEqual({ atMs: 10 }));
    inventory.reject(new Error("Inventory unavailable"));
    await waitFor(() => expect(state.error()).toBe("Inventory unavailable"));
    expect(actions(page)).toContainEqual({ label: "Unpin previous", disabled: false });
  });

  it("says why a snapshot cannot be deleted", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({
      capture: { selector: "active", phase: "creating", stale: false },
    });
    const page = await mountEnvironments(server);
    await waitFor(() => expect(page.state.refreshing()).toBe(false));
    const image = shownSnapshot(page);
    expect(page.state.snapshotActions(image)).toContainEqual({
      id: "delete",
      label: "Delete",
      disabled: true,
      reason: "Wait for capture to finish before deleting this snapshot.",
    });
    expect(page.state.canRecover(image)).toBe(false);
    await page.state.runSnapshotAction(image, "delete");
    await page.state.runSnapshotAction(image, "pin");
    expect(page.confirm).not.toHaveBeenCalled();
    expect(server.calls("crabbox.images.pin")).toEqual([]);
  });

  it("deletes after a confirmation and tells when the provider still has to", async () => {
    const page = await mountRebuildable();
    const { state, server, confirm } = page;
    server.answer("crabbox.images.delete", () => ({ status: "retiring" }));
    await state.runSnapshotAction(shownSnapshot(page), "delete");
    expect(confirm.mock.lastCall?.[0]).toMatchObject({ details: "image-app", danger: true });
    expect(server.calls("crabbox.images.delete")).toEqual([{ checkpointId: "image-app" }]);
    expect(state.notice()).toEqual(expect.stringMatching(/\w/u));
  });

  it("does not roll back once access was lost during the confirmation", async () => {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({ previous });
    const page = await mountRebuildable(server);
    const answer = Promise.withResolvers<boolean>();
    page.confirm.mockReturnValueOnce(answer.promise);
    const rollback = page.state.runSnapshotAction(shownSnapshot(page), "rollback");
    expect(page.confirm.mock.lastCall?.[0].details).toBe("image-app-previous");
    page.source.publish({ hello: gatewayHello(READ_METHODS) });
    answer.resolve(true);
    await rollback;
    expect(server.calls("crabbox.images.rollback")).toEqual([]);
  });
});

describe("recovery", () => {
  function pausedServer() {
    const server = createEnvironmentServer();
    server.world.snapshots = localSnapshots({
      capture: { selector: "capture-app", phase: "uncertain", stale: false },
    });
    return server;
  }

  it("needs an acknowledgement and then releases the capture", async () => {
    const server = pausedServer();
    const page = await mountEnvironments(server);
    await waitFor(() => expect(page.state.canRecover(shownSnapshot(page))).toBe(true));
    await page.state.recoverCapture(shownSnapshot(page));
    expect(page.confirm.mock.lastCall?.[0].requiredAcknowledgement).toBe(
      "I stopped the capture and cloud device and resolved remaining provider resources",
    );
    expect(server.calls("crabbox.images.recover")).toEqual([
      { selector: "capture-app", acknowledgeProviderCleanup: true },
    ]);
  });

  it("is not sent over a connection that changed during the confirmation", async () => {
    const server = pausedServer();
    const page = await mountEnvironments(server);
    await waitFor(() => expect(page.state.canRecover(shownSnapshot(page))).toBe(true));
    const answer = Promise.withResolvers<boolean>();
    page.confirm.mockReturnValueOnce(answer.promise);
    const recovery = page.state.recoverCapture(shownSnapshot(page));
    const asked = page.confirm.mock.lastCall?.[0].signal;
    expect(asked?.aborted).toBe(false);
    page.reconnect();
    expect(asked?.aborted).toBe(true);
    answer.resolve(true);
    await recovery;
    expect(server.calls("crabbox.images.recover")).toEqual([]);
  });
});

describe("settings", () => {
  const profiles = { "linux-build": machineProfile(), large: machineProfile("large") };

  it("counts usable devices and saves the pool limit", async () => {
    const server = createEnvironmentServer();
    server.world.preparedPool = { maxTotal: 7 };
    server.world.environments = [
      build("ready", { id: "usable" }),
      build("ready", { id: "expired", details: { expiresAtMs: Date.now() - 1 } }),
      build("ready", { id: "taken", worker: { attachedSessionIds: ["session"] } }),
      build("ready", { id: "stopping", status: "stopping" }),
    ];
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.pool.ready()).toBe(1));
    expect(state.pool.placeholder()).toBe("7");
    await waitFor(() => expect(state.pool.editable()).toBe(true));
    state.pool.edit("1.5");
    await state.pool.save();
    expect(state.pool.error()).toEqual(expect.stringMatching(/\w/u));
    expect(server.patches).toEqual([]);
    state.pool.edit("6");
    await state.pool.save();
    expect(JSON.parse(server.patches[0]!.raw)).toEqual({
      cloudWorkers: { preparedPool: { maxTotal: 6 } },
    });
    expect(state.pool.value()).toBe("6");
    expect(state.pool.error()).toBeNull();
  });

  it.each(["reconnect", "access loss"])(
    "does not report a pool save that outlived a %s",
    async (mode) => {
      const server = createEnvironmentServer();
      const pending = Promise.withResolvers<unknown>();
      server.patch = () => pending.promise;
      const { state, source, reconnect } = await mountEnvironments(server);
      await waitFor(() => expect(state.pool.editable()).toBe(true));
      state.pool.edit("6");
      const saving = state.pool.save();
      await waitFor(() => expect(server.patches).toHaveLength(1));
      expect(state.pool.editable()).toBe(false);
      if (mode === "reconnect") {
        reconnect();
      } else {
        source.publish({ hello: gatewayHello(BUILD_METHODS, ["operator.read"]) });
        expect(state.pool.value()).toBe("");
        source.publish({ hello: gatewayHello(BUILD_METHODS) });
      }
      await saving;
      pending.reject(new Error("Synthetic save failure"));
      await waitFor(() => expect(state.pool.editable()).toBe(true));
      expect(state.pool.error()).toBeNull();
    },
  );

  it("checks the minimum ages before it saves the retention policy", async () => {
    const server = createEnvironmentServer();
    const { state } = await mountEnvironments(server);
    const { policy } = state;
    await waitFor(() => expect(policy.editable()).toBe(true));
    expect(policy.values()).toEqual({
      refreshAfter: "24h",
      retainUnused: "14d",
      keepPrevious: "0",
    });
    policy.edit({ refreshAfter: "59m", retainUnused: "23h" });
    await policy.save();
    expect(policy.error()).toContain("Enter 1h or more for Refresh after.");
    policy.edit({ refreshAfter: "60m" });
    expect(policy.error()).toBeNull();
    await policy.save();
    expect(policy.error()).toContain("Enter 1d or more for Retain unused.");
    expect(server.patches).toEqual([]);
    policy.edit({ retainUnused: "3d", keepPrevious: "1" });
    await policy.save();
    expect(JSON.parse(server.patches[0]!.raw)).toEqual({
      plugins: {
        entries: {
          crabbox: {
            config: {
              warmImages: { refreshAfter: "60m", retainUnused: "3d", keepPrevious: 1 },
            },
          },
        },
      },
    });
    expect(policy.notice()).toEqual(expect.stringMatching(/\w/u));
  });

  it("changes the default machine of one repository only", async () => {
    const server = createEnvironmentServer({
      cloudWorkers: {
        profiles,
        projectProfiles: { [APP]: "linux-build", "github.com/acme/other": "linux-build" },
      },
    });
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.machine.editable()).toBe(true));
    state.machine.open();
    expect(state.machine.editing()).toBe(true);
    await state.machine.select("large");
    expect(JSON.parse(server.patches[0]!.raw)).toEqual({
      cloudWorkers: { projectProfiles: { [APP]: "large" } },
    });
    expect(state.machine.editing()).toBe(false);
  });

  it("closes the machine editor and its refusal when another repository is shown", async () => {
    const toasts = mountToasts();
    const server = createEnvironmentServer({
      cloudWorkers: {
        profiles,
        projectProfiles: { [APP]: "linux-build", "github.com/acme/tools": "large" },
      },
    });
    server.patch = () => {
      throw startRefusal();
    };
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.machine.editable()).toBe(true));
    state.machine.open();
    await state.machine.select("large");
    const active = () => toasts.toasts.filter((entry) => entry.active);
    expect(active()).toHaveLength(1);
    state.select("github.com/acme/tools");
    await waitFor(() => expect(active()).toEqual([]));
    expect(state.machine.editing()).toBe(false);
    expect(server.patches).toHaveLength(1);
  });

  it("cannot set a default for a repository without a remote", async () => {
    const server = createEnvironmentServer({ cloudWorkers: { profiles } });
    server.world.snapshots = localSnapshots({ projectLabel: "Local folder" });
    const { state } = await mountEnvironments(server);
    await waitFor(() => expect(state.current()?.label).toBe("Local folder"));
    await waitFor(() => expect(state.pool.editable()).toBe(true));
    expect(state.machine.unavailable()).not.toBeNull();
    state.machine.open();
    await state.machine.select("large");
    expect(state.machine.editing()).toBe(false);
    expect(server.patches).toEqual([]);
  });
});
