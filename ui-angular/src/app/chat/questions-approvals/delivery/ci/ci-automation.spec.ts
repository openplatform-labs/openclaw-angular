import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CronJob } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import {
  ciAutomationJobSpec,
  type CiAutomationOption,
} from "@ui/lib/session-pr-automation-spec.ts";
import {
  createPageInjector,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { createDeliveryGateway } from "../testing/delivery-gateway";
import { pullRequest } from "../testing/pull-requests";
import { createChecksDisclosure } from "./checks-disclosure";
import { createCiAutomation } from "./ci-automation";

const sessionKey = "agent:main:dashboard:ci-test";
const pr = pullRequest({
  owner: "example",
  repo: "project",
  number: 42,
  url: "https://github.com/example/project/pull/42",
});

function inventory(jobs: CronJob[]) {
  return {
    jobs,
    total: jobs.length,
    limit: 200,
    offset: 0,
    hasMore: false,
    nextOffset: null,
    snapshotRevision: "inventory",
  };
}
function job(sessionId: string, option: CiAutomationOption = "autoFix"): CronJob {
  return {
    ...ciAutomationJobSpec({ ...pr, agentId: "main", sessionKey, sessionId }, option),
    id: `${option}-${sessionId}`,
    enabled: true,
    createdAtMs: 1,
    updatedAtMs: 1,
    state: {},
    configRevision: "v1",
  };
}

type Write = (params: unknown) => Promise<unknown>;

function mount() {
  const harness = createDeliveryGateway();
  const server = {
    jobs: [] as CronJob[],
    enabled: true,
    read: undefined as Promise<ReturnType<typeof inventory>> | undefined,
    writes: {} as Partial<Record<string, Write>>,
  };
  const answer: RequestHandler = async (method, params) => {
    if (method === "cron.status") {
      return { enabled: server.enabled, triggersEnabled: true, jobs: server.jobs.length };
    }
    return server.writes[method]?.(params) ?? server.read ?? inventory(server.jobs);
  };
  harness.request.mockImplementation(answer);
  const gateway = signal<ApplicationGateway | undefined>(harness.gateway);
  const sessionId = signal("first");
  const presented = signal(true);
  const page = createPageInjector();
  const { automation, menu } = runInInjectionContext(page, () => {
    const disclosure = createChecksDisclosure({ presented });
    return {
      menu: disclosure,
      automation: createCiAutomation({
        gateway,
        pullRequest: signal(pr),
        sessionKey: signal(sessionKey),
        sessionId,
        visible: disclosure.shown,
        close: disclosure.close,
      }),
    };
  });
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      TestBed.tick();
      await new Promise((resolve) => setTimeout(resolve));
    }
  };
  const row = (option: CiAutomationOption = "autoFix") => {
    const found = automation.view().rows.find((candidate) => candidate.option === option);
    if (!found) {
      throw new Error(`No row ${option}`);
    }
    return found;
  };
  return {
    harness,
    server,
    snapshot: harness.publish,
    gateway,
    sessionId,
    presented,
    page,
    menu,
    automation,
    settle,
    row,
    view: automation.view,
    async open() {
      menu.toggle(true);
      await settle();
    },
    calls: (method: string) => harness.request.mock.calls.filter(([name]) => name === method),
    changed: () => harness.emit("cron.inventory.changed"),
    checked: () => [row().checked, row("autoMerge").checked],
  };
}

/** Port of ui/src/pages/chat/components/chat-ci-automation-control.test.ts. */
describe("CI automation", () => {
  it("shows what blocks auto-fix without turning it off", async () => {
    const h = mount();
    const fix = job("first");
    fix.state.triggerState = { blocked: "Feedback remains unresolved" };
    h.server.jobs = [fix];
    await h.open();
    expect(h.row()).toMatchObject({ checked: true, problems: ["Feedback remains unresolved"] });
    h.server.jobs = [{ ...fix, state: { triggerState: { blocked: null } } }];
    h.changed();
    await h.settle();
    expect(h.row()).toMatchObject({ checked: true, problems: [] });
  });

  it("tells why an automation stopped, and that the scheduler is off", async () => {
    const h = mount();
    const merge = job("first", "autoMerge");
    merge.enabled = false;
    merge.state = {
      lastError: "No permission",
      autoDisabled: { reason: "consecutive-failures", consecutiveErrors: 3, atMs: 1 },
    } as CronJob["state"];
    h.server.jobs = [merge];
    h.server.enabled = false;
    await h.open();
    expect(h.row("autoMerge")).toMatchObject({
      checked: false,
      problems: [
        "Automatically disabled after 3 failed replies.",
        "Couldn’t complete this automation: No permission",
      ],
    });
    expect(h.view().schedulerWarning).toBe(
      "The scheduler is disabled. Enabled automations won’t run.",
    );
  });

  it("announces the first read only", async () => {
    const h = mount();
    const read = Promise.withResolvers<ReturnType<typeof inventory>>();
    h.server.read = read.promise;
    await h.open();
    expect(h.calls("cron.list")).toHaveLength(1);
    expect(h.view()).toMatchObject({
      reading: true,
      readingLabel: "Loading…",
      disabled: true,
      disabledReason: undefined,
    });
    read.resolve(inventory([]));
    await h.settle();
    expect(h.view()).toMatchObject({
      reading: false,
      readingLabel: undefined,
      disabled: false,
    });
    h.server.read = new Promise(() => {});
    h.changed();
    await h.settle();
    expect(h.calls("cron.list")).toHaveLength(2);
    expect(h.view()).toMatchObject({ reading: false, disabled: false });
  });

  it("stays disabled after a failed read until a retry succeeds", async () => {
    const h = mount();
    h.server.read = Promise.reject(new Error("Inventory unavailable"));
    await h.open();
    expect(h.view()).toMatchObject({
      disabled: true,
      error: { message: "Inventory unavailable", retryLabel: "Try again", retryDisabled: false },
    });
    h.automation.change("autoFix", true);
    expect(h.calls("cron.add")).toEqual([]);
    h.server.read = undefined;
    h.automation.retry();
    await h.settle();
    expect(h.view()).toMatchObject({ disabled: false, error: undefined });
    expect(h.calls("cron.list")).toHaveLength(2);
    expect(h.checked()).toEqual([false, false]);
  });

  it("keeps two changes through an old read and answers in another order", async () => {
    const h = mount();
    const staleRead = Promise.withResolvers<ReturnType<typeof inventory>>();
    const fixWrite = Promise.withResolvers<unknown>();
    const mergeWrite = Promise.withResolvers<unknown>();
    const fix = job("first");
    const merge = job("first", "autoMerge");
    h.server.jobs = [fix];
    h.server.writes = {
      "cron.update": () => fixWrite.promise,
      "cron.add": () => mergeWrite.promise,
    };
    await h.open();
    h.server.read = staleRead.promise;
    h.changed();
    await h.settle();
    expect(h.calls("cron.list")).toHaveLength(2);
    h.automation.change("autoFix", false);
    expect(h.row()).toMatchObject({ checked: false, saving: true });
    expect(h.view().disabled).toBe(false);
    expect(h.row("autoMerge").saving).toBe(false);
    h.automation.change("autoFix", true);
    expect(h.calls("cron.update")).toHaveLength(1);
    h.automation.change("autoMerge", true);
    expect(h.checked()).toEqual([false, true]);
    h.server.read = undefined;
    staleRead.resolve(inventory([job("first")]));
    await h.settle();
    expect(h.checked()).toEqual([false, true]);
    h.server.jobs = [fix, merge];
    mergeWrite.resolve({ job: merge });
    h.changed();
    h.changed();
    await h.settle();
    expect(h.row()).toMatchObject({ checked: false, saving: true });
    expect(h.row("autoMerge").saving).toBe(false);
    expect(h.calls("cron.list")).toHaveLength(2);
    const disabledFix = { ...fix, enabled: false, configRevision: "v2" };
    h.server.jobs = [disabledFix, merge];
    fixWrite.resolve(disabledFix);
    await h.settle();
    expect(h.calls("cron.list")).toHaveLength(3);
    expect(h.checked()).toEqual([false, true]);
    expect(h.row().saving).toBe(false);
  });

  it("keeps the error of a lost answer, and reads without sending again", async () => {
    const h = mount();
    const fixWrite = Promise.withResolvers<unknown>();
    const mergeWrite = Promise.withResolvers<unknown>();
    h.server.writes["cron.add"] = (params) =>
      JSON.stringify(params).includes(":autoFix") ? fixWrite.promise : mergeWrite.promise;
    await h.open();
    h.automation.change("autoFix", true);
    h.automation.change("autoMerge", true);
    h.changed();
    fixWrite.reject(new Error("Lost acknowledgement"));
    await h.settle();
    expect(h.checked()).toEqual([false, true]);
    expect(h.view()).toMatchObject({
      disabled: true,
      error: { message: "Lost acknowledgement", retryDisabled: true },
    });
    h.server.jobs = [job("first"), job("first", "autoMerge")];
    h.server.writes = {};
    mergeWrite.resolve({ job: job("first", "autoMerge") });
    await h.settle();
    expect(h.checked()).toEqual([true, true]);
    expect(h.view().error?.message).toBe("Lost acknowledgement");
    h.automation.retry();
    expect(h.view().error).toBeUndefined();
    await h.settle();
    expect(h.view()).toMatchObject({ error: undefined, disabled: false });
    expect(h.calls("cron.add")).toHaveLength(2);
  });

  it.each([
    ["identity", "Automations need a verified session identity."],
    ["connection", "You need read access to view automations."],
    ["read scope", "You need read access to view automations."],
  ])("asks for nothing without %s", async (missing, reason) => {
    const h = mount();
    if (missing === "identity") {
      h.sessionId.set("");
    } else if (missing === "connection") {
      h.snapshot({ phase: "reconnecting" });
    } else {
      h.snapshot({ hello: gatewayHello([], ["operator.sessions.read"]) });
    }
    await h.open();
    expect(h.harness.request).not.toHaveBeenCalled();
    expect(h.view()).toMatchObject({ disabled: true, reading: false });
    expect(h.view().disabledReason).toContain(reason);
  });

  it("shows the settings to a reader, who cannot change them", async () => {
    const h = mount();
    h.snapshot({ hello: gatewayHello([], ["operator.read"]) });
    h.server.jobs = [job("first")];
    await h.open();
    expect(h.row().checked).toBe(true);
    expect(h.view()).toMatchObject({
      disabled: true,
      disabledReason: "You need admin access to change automations.",
    });
    h.automation.change("autoFix", false);
    expect(h.calls("cron.update")).toEqual([]);
  });

  it("ignores an old read after the session changed, and closes", async () => {
    const h = mount();
    const oldRead = Promise.withResolvers<ReturnType<typeof inventory>>();
    h.server.read = oldRead.promise;
    await h.open();
    const abort = h.calls("cron.list")[0]?.[2]?.signal;
    h.sessionId.set("replacement");
    TestBed.tick();
    expect(abort?.aborted).toBe(true);
    expect(h.menu.open()).toBe(false);
    h.server.read = undefined;
    await h.open();
    oldRead.resolve(inventory([job("first")]));
    await h.settle();
    expect(h.row().checked).toBe(false);
    expect(h.view().disabled).toBe(false);
  });

  it("never changes another session with what the old one showed", async () => {
    const h = mount();
    await h.open();
    h.sessionId.set("replacement");
    h.automation.change("autoMerge", true);
    expect(h.calls("cron.add")).toHaveLength(0);
    await h.settle();
    expect(h.menu.open()).toBe(false);
  });

  it("finishes a change while hidden, and reads when it is shown again", async () => {
    const h = mount();
    const pending = Promise.withResolvers<unknown>();
    h.server.writes["cron.add"] = () => pending.promise;
    await h.open();
    h.automation.change("autoFix", true);
    h.presented.set(false);
    await h.settle();
    expect(h.row()).toMatchObject({ checked: true, saving: true });
    h.presented.set(true);
    await h.settle();
    expect(h.row().saving).toBe(true);
    expect(h.calls("cron.list")).toHaveLength(1);
    h.presented.set(false);
    await h.settle();
    h.server.jobs = [job("first")];
    pending.resolve({ job: h.server.jobs[0] });
    await h.settle();
    expect(h.calls("cron.list")).toHaveLength(1);
    expect(h.row()).toMatchObject({ checked: true, saving: false });
    h.presented.set(true);
    await h.settle();
    expect(h.menu.open()).toBe(true);
    expect(h.calls("cron.list")).toHaveLength(2);
    expect(h.calls("cron.add")).toHaveLength(1);
  });

  it.each(["session", "auth", "gateway"])(
    "ignores a refused change after another %s",
    async (change) => {
      const h = mount();
      const pending = Promise.withResolvers<unknown>();
      h.server.writes["cron.add"] = () => pending.promise;
      await h.open();
      h.automation.change("autoFix", true);
      if (change === "session") {
        h.sessionId.set("replacement");
        TestBed.tick();
        await h.open();
      } else if (change === "auth") {
        h.snapshot({ hello: gatewayHello([], ["operator.read"]) });
      } else {
        h.gateway.set(createDeliveryGateway().gateway);
      }
      await h.settle();
      expect(h.row()).toMatchObject({ checked: false, saving: false });
      pending.reject(new Error("Old context failure"));
      await h.settle();
      expect(JSON.stringify(h.view())).not.toContain("Old context failure");
      expect(h.row().checked).toBe(false);
      expect(h.calls("cron.add")).toHaveLength(1);
    },
  );

  it("does not apply an old change to a new connection, and does not repeat it", async () => {
    const h = mount();
    const pending = Promise.withResolvers<unknown>();
    h.server.jobs = [job("first")];
    h.server.writes["cron.update"] = () => pending.promise;
    await h.open();
    h.automation.change("autoFix", false);
    h.snapshot({ phase: "reconnecting" });
    await h.settle();
    h.server.writes = {};
    h.snapshot({ phase: "connected" });
    await h.settle();
    expect(h.row()).toMatchObject({ checked: true, saving: false });
    expect(h.view().disabled).toBe(false);
    pending.resolve({ ...job("first"), enabled: false });
    await h.settle();
    expect(h.row().checked).toBe(true);
    expect(h.calls("cron.update")).toHaveLength(1);
  });

  it("stops with its row", async () => {
    const h = mount();
    await h.open();
    h.page.destroy();
    h.changed();
    await h.settle();
    expect(h.calls("cron.list")).toHaveLength(1);
    expect([h.harness.events.size, h.harness.listeners.size]).toEqual([0, 0]);
  });
});
