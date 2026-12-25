import { TestBed } from "@angular/core/testing";
import type { CronJob } from "@ui/api/types.ts";
import { createConnectionBootstrapCoordinator } from "@ui/app/connection-bootstrap.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { AutomationResetReview } from "./automation-reset-review";
import {
  callsFor,
  createCronGateway,
  createCronJob,
  cronClient,
  cronRpc,
  mountCronPage,
  operatorHello,
  settle,
  viewerProfile,
  waitFor,
} from "./testing/cron-fixture";

const paused = [
  { id: "one", name: "Morning digest", revision: "rev1", wasEnabled: true },
  { id: "two", name: "Travel report", revision: "rev2", wasEnabled: false },
  { id: "stream", name: "Monitor", revision: "rev4", wasEnabled: true, recreate: true },
];

function review(handlers: Parameters<typeof cronRpc>[0], scopes = ["operator.admin"]) {
  const request = cronRpc(handlers);
  const client = cronClient(request);
  const gateway = createCronGateway(client);
  gateway.publish({ hello: operatorHello(scopes) });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway.gateway }, AutomationResetReview],
  });
  return { request, client, gateway, review: TestBed.inject(AutomationResetReview) };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it("restores the reviewed revisions after confirmation and reports the outcome", async () => {
  let remaining = paused;
  const { request, review: state } = review({
    "cron.listSuspended": () => ({ jobs: remaining }),
    "cron.reauthorize": () => {
      remaining = paused.slice(2);
      return {
        restored: [{ id: "one", enabled: true }],
        skipped: [{ id: "two", reason: "changed" }],
      };
    },
  });
  expect(state.mayHavePaused()).toBe(true);
  await waitFor(() => expect(state.jobs()).toHaveLength(3));
  expect([state.visible(), state.canRestore()]).toEqual([true, true]);
  const confirm = vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValueOnce(false);
  await state.restore();
  expect(callsFor(request, "cron.reauthorize")).toHaveLength(0);
  confirm.mockResolvedValueOnce(true);
  await state.restore();
  expect(callsFor(request, "cron.reauthorize")).toEqual([
    [
      "cron.reauthorize",
      {
        jobs: [
          { id: "one", revision: "rev1" },
          { id: "two", revision: "rev2" },
        ],
      },
    ],
  ]);
  expect(state.result()).toMatchObject({
    enabled: 1,
    disabled: 0,
    skipped: [{ name: "Travel report", reason: "changed" }],
  });
  expect([state.hasEligible(), state.canRestore()]).toEqual([false, false]);
  state.dismissResult();
  expect(state.result()).toBeNull();
});

it("cancels an open question and hides the list when access is lost", async () => {
  const {
    request,
    gateway,
    review: state,
  } = review({
    "cron.listSuspended": () => ({ jobs: paused.slice(0, 1) }),
  });
  await waitFor(() => expect(state.canRestore()).toBe(true));
  const restoring = state.restore();
  const dialogs = TestBed.inject(DialogService);
  await waitFor(() => expect(dialogs.active()).not.toBeNull());
  gateway.publish({ hello: operatorHello(["operator.read"]) });
  await restoring;
  expect(dialogs.active()).toBeNull();
  expect(state.jobs()).toEqual([]);
  expect(callsFor(request, "cron.reauthorize")).toHaveLength(0);
});

it("offers a retry after a failed read", async () => {
  let fail = true;
  const { review: state } = review({
    "cron.listSuspended": () => {
      if (fail) {
        throw new Error("unavailable");
      }
      return { jobs: paused };
    },
  });
  await waitFor(() => expect(state.error()).toBe("load"));
  expect([state.visible(), state.canRestore(), state.needsVerification()]).toEqual([
    true,
    false,
    false,
  ]);
  fail = false;
  await state.refresh();
  expect(state.error()).toBeNull();
  expect(state.jobs()).toHaveLength(3);
});

it("restores nothing from a list that could not be read again", async () => {
  let fail = false;
  const { request, review: state } = review(
    {
      "cron.listSuspended": () => {
        if (fail) {
          throw new Error("unavailable");
        }
        return { jobs: paused.slice(0, 2) };
      },
      "cron.get": (params) =>
        createCronJob((params as { id: string }).id, { enabled: false, configRevision: "rev1" }),
    },
    ["operator.write"],
  );
  await waitFor(() => expect(state.jobs()).toHaveLength(2));
  expect([state.canRestore(), state.needsVerification()]).toEqual([true, true]);
  fail = true;
  await state.refresh();
  expect(state.jobs()).toHaveLength(2);
  expect(state.error()).toBe("load");
  expect([state.canRestore(), state.needsVerification()]).toEqual([false, false]);
  const confirm = vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValue(true);
  await state.restore();
  expect(confirm).not.toHaveBeenCalled();
  expect(callsFor(request, "cron.reauthorize")).toHaveLength(0);
});

it("keeps host jobs out of a writer's restore until an administrator signs in", async () => {
  const suspended = (id: string) => ({ id, name: id, revision: "reviewed", wasEnabled: true });
  const definition = (id: string, overrides: Partial<CronJob> = {}) =>
    createCronJob(id, { enabled: false, configRevision: "reviewed", ...overrides });
  const definitions = new Map<string, unknown>([
    ["command", definition("command", { payload: { kind: "command", argv: ["fixture"] } })],
    [
      "stream",
      definition("stream", {
        schedule: { kind: "stream", command: ["fixture"] },
        streamExecutionHost: "gateway",
      }),
    ],
    ["on-exit", definition("on-exit", { schedule: { kind: "on-exit", command: "fixture" } })],
    ["ordinary", definition("ordinary")],
    ["stale", definition("stale", { configRevision: "changed" })],
    ["incomplete", { id: "incomplete", configRevision: "reviewed", schedule: {}, payload: {} }],
  ]);
  let remaining = [...definitions.keys(), "unavailable"].map(suspended);
  const {
    request,
    gateway,
    review: state,
  } = review(
    {
      "cron.listSuspended": () => ({ jobs: remaining }),
      "cron.get": (params) => {
        const found = definitions.get((params as { id: string }).id);
        if (!found) {
          throw new Error("Unavailable");
        }
        return found;
      },
      "cron.reauthorize": () => {
        remaining = remaining.filter(({ id }) => id !== "ordinary");
        return { restored: [{ id: "ordinary", enabled: true }], skipped: [] };
      },
    },
    ["operator.write", "operator.read"],
  );
  const blocked = () => Object.fromEntries(state.jobs().map((job) => [job.id, job.blocked]));
  await waitFor(() =>
    expect(blocked()).toEqual({
      command: "admin",
      stream: "admin",
      "on-exit": "admin",
      ordinary: undefined,
      stale: "unknown",
      incomplete: "unknown",
      unavailable: "unknown",
    }),
  );
  expect([state.canRestore(), state.needsVerification()]).toEqual([true, true]);
  expect(state.restoreLabel()).toBe("Restore eligible automations");
  vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValue(true);
  await state.restore();
  expect(callsFor(request, "cron.reauthorize")).toEqual([
    ["cron.reauthorize", { jobs: [{ id: "ordinary", revision: "reviewed" }] }],
  ]);
  expect(state.canRestore()).toBe(false);
  await state.restore();
  expect(callsFor(request, "cron.reauthorize")).toHaveLength(1);
  definitions.set("unavailable", definition("unavailable"));
  await state.refresh();
  expect(blocked()).toMatchObject({ unavailable: undefined, stale: "unknown" });
  expect(state.canRestore()).toBe(true);
  gateway.publish({ hello: operatorHello(["operator.admin"]) });
  await waitFor(() => expect(state.jobs()).toHaveLength(6));
  expect(state.jobs().every((job) => job.blocked === undefined)).toBe(true);
});

it("lets a member with automation access restore their own jobs", async () => {
  let own = paused.slice(0, 1);
  const { request, review: state } = review(
    {
      "cron.listSuspended": () => ({ jobs: own }),
      "cron.reauthorize": () => {
        own = [];
        return { restored: [{ id: "one", enabled: true }], skipped: [] };
      },
    },
    ["operator.read", "operator.cron"],
  );
  await waitFor(() => expect(state.canRestore()).toBe(true));
  vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValue(true);
  await state.restore();
  expect(state.result()).toMatchObject({ enabled: 1, disabled: 0, skipped: [] });
  expect(callsFor(request, "cron.reauthorize")).toEqual([
    ["cron.reauthorize", { jobs: [{ id: "one", revision: "rev1" }] }],
  ]);
});

it("reads the list again after an uncertain restore instead of repeating it", async () => {
  let remaining = paused.slice(0, 2);
  const { request, review: state } = review({
    "cron.listSuspended": () => ({ jobs: remaining }),
    "cron.reauthorize": () => {
      remaining = [];
      throw new Error("lost response");
    },
  });
  await waitFor(() => expect(state.canRestore()).toBe(true));
  vi.spyOn(TestBed.inject(DialogService), "confirm").mockResolvedValue(true);
  await state.restore();
  expect(state.jobs()).toEqual([]);
  expect([state.error(), state.visible(), state.busy()]).toEqual(["restore", true, false]);
  expect(callsFor(request, "cron.reauthorize")).toHaveLength(1);
  expect(callsFor(request, "cron.listSuspended")).toHaveLength(2);
});

it("ignores a late list that belongs to the previous person", async () => {
  const stale = Promise.withResolvers<unknown>();
  const list = vi.fn<() => unknown>(() => ({ jobs: [] })).mockReturnValueOnce(stale.promise);
  const { gateway, review: state } = review({ "cron.listSuspended": list });
  TestBed.tick();
  expect(state.jobs()).toEqual([]);
  expect(list).toHaveBeenCalledOnce();
  gateway.publish({ selfUser: viewerProfile("bob") });
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  stale.resolve({ jobs: paused });
  await settle();
  expect(state.jobs()).toEqual([]);
});

it.each(["the reply finishes", "it is opened", "access is lost"])(
  "waits with its read after a reconnect until %s",
  async (outcome) => {
    const jobs = paused.slice(0, 2);
    const list = vi.fn(() => ({ jobs }));
    const { client, gateway, review: state } = review({ "cron.listSuspended": list });
    const mounted = mountCronPage(client, { gateway });
    const bootstrap = createConnectionBootstrapCoordinator();
    const pane = {};
    try {
      await waitFor(() => expect(state.jobs()).toEqual(jobs));
      gateway.publish({ phase: "reconnecting", hello: null });
      bootstrap.setForegroundRoute("main");
      bootstrap.setForegroundPane(pane, {
        client,
        sessionKey: "main",
        ready: true,
        replyRunId: () => "reply",
      });
      bootstrap.prioritizeReconnect(client);
      gateway.publish({ phase: "connected", hello: operatorHello(["operator.cron"]) });
      gateway.emit();
      gateway.emit("openclawId.people.changed");
      await settle();
      expect(list).toHaveBeenCalledOnce();
      if (outcome === "it is opened") {
        mounted.route("?paused");
        await waitFor(() => expect(state.jobs()).toEqual(jobs));
        expect(list).toHaveBeenCalledTimes(2);
      } else if (outcome === "access is lost") {
        gateway.publish({ hello: operatorHello(["operator.read"]) });
      }
      bootstrap.completeReply(["main"], "reply");
      await settle();
      if (outcome === "access is lost") {
        expect(list).toHaveBeenCalledOnce();
        expect(state.jobs()).toEqual([]);
        return;
      }
      await waitFor(() => expect(state.jobs()).toEqual(jobs));
      gateway.emit("openclawId.people.changed", { activityOnly: true });
      await settle();
      expect(list).toHaveBeenCalledTimes(2);
    } finally {
      bootstrap.reset();
      mounted.destroy();
    }
  },
);
