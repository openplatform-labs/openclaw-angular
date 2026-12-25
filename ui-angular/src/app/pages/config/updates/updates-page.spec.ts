import { signal } from "@angular/core";
import { createApplicationOverlays } from "@ui/app/overlays.ts";
import type { RequestFn } from "@ui/app/overlays-access.test-support.ts";
import type { ConfirmAndStartUpdateParams } from "@ui/app/update-confirmation.ts";
import { updateRunHarness } from "@ui/app/update-run.test-support.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { registerUpdateConfirmation } from "../../../shell/frame/substitutes/update-confirmation";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import { mountConfigPage, publishConfigSource } from "../shell/testing/config-page-fixture";
import { nativeSettings } from "./testing/updates-fixture";
import { createUpdatesPage } from "./updates-page";

function mount(partial: Parameters<typeof mountConfigPage>[0]) {
  const config = mountConfigPage(partial, { pageId: "updates" });
  const full = signal(false);
  const page = createRoot((dispose) => {
    onTestFinished(dispose);
    return createUpdatesPage(config.context, config.state, full);
  });
  flush();
  const action = (name: string) => {
    const current = page.gateway.current();
    return current && "actions" in current
      ? current.actions.find((button) => button.name === name)
      : undefined;
  };
  return { ...config, page, full, action };
}

const connected = (methods: string[]) => ({
  snapshot: {
    client: {},
    phase: "connected",
    hello: {
      auth: { role: "operator", scopes: ["operator.admin"] },
      features: { methods },
      server: { version: "2026.8.1" },
    },
  },
});

function mountOnOverlays(request: RequestFn, version: string) {
  const harness = updateRunHarness(request);
  const { hello } = harness.gateway.snapshot;
  if (!hello) {
    throw new Error("Expected a connected gateway");
  }
  harness.update({
    selfUser: { id: "synthetic-admin" },
    hello: {
      ...hello,
      server: { version },
      features: { methods: ["update.run", "update.status", "update.report"] },
    },
  });
  const overlays = createApplicationOverlays(harness.gateway);
  onTestFinished(() => overlays.dispose());
  return { harness, overlays, ...mount({ gateway: harness.gateway, overlays }) };
}

describe("updates page", () => {
  it("routes policy edits through the configuration owner", () => {
    const patchForm = vi.fn();
    const { page } = mount({
      runtimeConfig: {
        canSet: true,
        state: {
          connected: true,
          configForm: { update: { channel: "stable", auto: { enabled: true } } },
        },
        patchForm,
      },
      gateway: connected(["update.run"]),
      overlays: { snapshot: { updateSchedule: { channel: "stable", autoEnabled: false } } },
    });
    const facts = page.gateway.facts();
    facts.channel.change("beta");
    facts.checks.change(false);
    facts.automatic?.change(false);
    page.gateway.schedule.choose("daily");
    expect(patchForm.mock.calls).toEqual([
      [["update", "channel"], "beta"],
      [["update", "checkOnStart"], false],
      [["update", "auto", "enabled"], false],
      [["update", "auto", "schedule"], "0 3 * * *"],
    ]);
  });

  it("hands over from the automatic status read to a manual one", async () => {
    const initial = Promise.withResolvers<boolean>();
    const manual = Promise.withResolvers<boolean>();
    const refreshUpdateStatus = vi
      .fn<() => Promise<boolean>>()
      .mockReturnValueOnce(initial.promise)
      .mockReturnValueOnce(manual.promise);
    const { page, context } = mount({
      gateway: connected(["update.status", "update.run"]),
      overlays: { refreshUpdateStatus, snapshot: { updateStatusRefreshing: false } },
    });
    const title = () => page.gateway.current()?.title;
    expect(title()).toBe("Checking for updates…");
    initial.reject(new Error("Synthetic status read failed"));
    await waitForSettled(() => expect(title()).toBe("Synthetic status read failed"));

    page.gateway.facts().check?.run();
    const current = page.gateway.current();
    if (current && "actions" in current) {
      current.actions.find(({ name }) => name === "check")?.run();
    }
    expect(refreshUpdateStatus).toHaveBeenCalledTimes(2);
    Object.assign(context.overlays.snapshot, { updateStatusRefreshing: true });
    publishConfigSource(context.overlays);
    expect(title()).toBe("Checking for updates…");
    manual.resolve(true);
    Object.assign(context.overlays.snapshot, { updateStatusRefreshing: false });
    publishConfigSource(context.overlays);
    expect(title()).not.toMatch(/Checking|Synthetic/u);
  });

  it.each([true, false])("counts the running step up only while it is live: %s", async (live) => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    onTestFinished(() => void vi.useRealTimers());
    const { page } = mount({
      gateway: connected(["update.run"]),
      overlays: {
        snapshot: {
          updateRunning: true,
          updateRunLive: live,
          updateRun: createUpdateRunFixture({
            steps: [{ step: "staging", status: "in_progress", startedAtMs: Date.now() - 5_000 }],
          }),
        },
      },
    });
    const step = () => {
      const current = page.gateway.current();
      return current && "steps" in current ? current.steps[0] : undefined;
    };
    expect(step()).toMatchObject({ timer: live });
    expect(step()?.detail).toContain(live ? "5s so far" : "In progress");
    vi.advanceTimersByTime(2_000);
    flush();
    expect(step()?.detail).toContain(live ? "7s so far" : "In progress");
  });

  it("compares a previous failure with the version of the connected Gateway", async () => {
    const run = createUpdateRunFixture({
      phase: "finished",
      status: "failed",
      reason: "global-install-failed",
      verification: { serviceRunning: true, runningVersion: "1.0.0" },
      finishedAtMs: Date.now(),
    });
    const { overlays, page, action } = mountOnOverlays(
      async (method) => (method === "update.status" ? { lastRun: run } : {}),
      "2.0.0",
    );
    await overlays.refreshUpdateStatus();
    flush();
    const current = page.gateway.current();
    expect(current && "body" in current ? current.body?.text : null).toContain(
      "Last update run failed",
    );
    expect(action("retry")).toBeUndefined();
  });

  it("asks before an update, bound to the Gateway of that moment", async () => {
    const answer = Promise.withResolvers<void>();
    const confirm = vi.fn((_params: ConfirmAndStartUpdateParams) => answer.promise);
    onTestFinished(registerUpdateConfirmation(confirm));
    const request = vi.fn<RequestFn>(async (method) =>
      method === "update.status"
        ? {
            updateAvailable: { channel: "stable", currentVersion: "1.0.0", latestVersion: "2.0.0" },
          }
        : {},
    );
    const { harness, overlays, action } = mountOnOverlays(request, "1.0.0");
    await overlays.refreshUpdateStatus();
    flush();
    action("update")?.run();
    expect(action("update")?.disabled).toBe(true);
    await waitForSettled(() => expect(confirm).toHaveBeenCalledOnce());
    const params = confirm.mock.calls[0]?.[0];
    expect(params).toMatchObject({
      viaNativeApp: false,
      updateAvailable: { latestVersion: "2.0.0" },
    });
    expect(params?.isCurrentTarget()).toBe(true);
    harness.gateway.connection.gatewayUrl = "ws://other-gateway.test";
    harness.update({ client: createTestGatewayClient(async () => ({})) });
    expect(params?.isCurrentTarget()).toBe(false);
    expect(request.mock.calls.some(([method]) => method === "update.run")).toBe(false);
    answer.resolve();
  });

  it("releases a pending report when the connection is replaced, without its late failure", async () => {
    const report = Promise.withResolvers<unknown>();
    const run = createUpdateRunFixture({
      status: "failed",
      phase: "finished",
      reason: "build-failed",
    });
    const request = vi.fn<RequestFn>((method) =>
      method === "update.report" ? report.promise : Promise.resolve({ lastRun: run }),
    );
    const { harness, overlays, action } = mountOnOverlays(request, "2026.8.1");
    await waitForSettled(() => expect(action("report")?.disabled).toBe(false));
    action("report")?.run();
    await waitForSettled(() =>
      expect(request.mock.calls.some(([method]) => method === "update.report")).toBe(true),
    );
    expect(action("report")?.disabled).toBe(true);
    harness.update({ client: createTestGatewayClient(async () => ({ lastRun: run })) });
    await waitForSettled(() => expect(action("report")?.disabled).toBe(false));
    report.reject(new Error("Retired report preview failed"));
    await report.promise.catch(() => undefined);
    flush();
    expect(overlays.snapshot.updateFailureReportNotice).toBeNull();
  });

  it("shows the updater of the app beside the current state only", () => {
    const { capability } = nativeSettings(createNativeDeviceSettingsSnapshot());
    const { page, full } = mount({
      gateway: { snapshot: { client: null, phase: "offline", hello: null } },
      nativeDeviceSettings: capability,
    });
    expect(page.device.view()?.title).toBe("This Mac");
    expect(page.showDevice()).toBe(true);
    full.set(true);
    expect(page.showDevice()).toBe(false);
    expect(page.reportClient()).toBeNull();
  });
});
