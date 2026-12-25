import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ConfirmAndStartUpdateParams, UpdateProgress } from "@ui/app/update-confirmation.ts";
import { restorePropertyDescriptor } from "@ui/test-helpers/property-descriptor.ts";
import { createUpdateRunFixture } from "@ui/test-helpers/update-run.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UpdateFlow } from "./update-flow";

/* What the tests of the dialog do not reach: who installs, and going back to the question. */

let originalWebkit: PropertyDescriptor | undefined;

beforeEach(() => {
  originalWebkit = Object.getOwnPropertyDescriptor(window, "webkit");
  vi.useFakeTimers();
});
afterEach(() => {
  restorePropertyDescriptor(window, "webkit", originalWebkit);
  vi.useRealTimers();
});

function installNativeBridge() {
  const postMessage = vi.fn();
  Object.defineProperty(window, "webkit", {
    configurable: true,
    value: { messageHandlers: { openclawUpdate: { postMessage } } },
  });
  return postMessage;
}

const target = (latestVersion: string) => ({
  updateAvailable: { channel: "stable", currentVersion: "1.0.0", latestVersion },
  updateSchedule: null,
});

function start(overrides: Partial<ConfirmAndStartUpdateParams> = {}) {
  let listener: ((progress: UpdateProgress) => void) | undefined;
  const stopWatching = vi.fn();
  const startGatewayUpdate = vi.fn();
  const closed = vi.fn();
  const flow = new UpdateFlow(
    {
      ...target("2.0.0"),
      canStartNativeUpdate: () => true,
      isCurrentTarget: () => true,
      viaNativeApp: false,
      startGatewayUpdate,
      watchUpdateProgress: (next) => {
        listener = next;
        push({});
        return stopWatching;
      },
      ...overrides,
    },
    closed,
  );
  function push(progress: Partial<UpdateProgress>): void {
    listener?.({
      run: null,
      busy: false,
      connected: true,
      restartScheduled: false,
      live: true,
      failure: null,
      ...progress,
    });
  }
  return { flow, push, startGatewayUpdate, stopWatching, closed };
}

const actions = (flow: UpdateFlow) => [...flow.view().actions];

it("gives an update back to the Mac app when the app returns, and asks again", async () => {
  const { flow, startGatewayUpdate } = start({ prepareGatewayFallback: vi.fn() });
  expect(flow.view().title).toBe("Update and restart?");
  const postMessage = installNativeBridge();
  await flow.confirm();
  expect(flow.view().title).toBe("Update Mac app and restart?");
  expect(postMessage).not.toHaveBeenCalled();
  await flow.confirm();
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "start-update" });
  expect(startGatewayUpdate).not.toHaveBeenCalled();
  expect(flow.closed()).toBe(true);
});

it("doesn’t hand an update to the Mac app without the permission to start it", async () => {
  const { flow, startGatewayUpdate } = start({
    canStartNativeUpdate: () => false,
    prepareGatewayFallback: vi.fn(),
  });
  const postMessage = installNativeBridge();
  await flow.confirm();
  expect(flow.view().error).toContain("You need admin access");
  expect(flow.view().title).toBe("Update and restart?");
  expect(postMessage).not.toHaveBeenCalled();
  expect(startGatewayUpdate).not.toHaveBeenCalled();
});

it("asks for the gateway with a fresh target when the Mac app is gone", async () => {
  const fresh = createDeferred<ReturnType<typeof target> | null>();
  const prepareGatewayFallback = vi.fn(() => fresh.promise);
  const { flow, startGatewayUpdate } = start({ viaNativeApp: true, prepareGatewayFallback });
  const confirming = flow.confirm();
  expect(flow.view()).toMatchObject({ checking: true, title: "Update Mac app and restart?" });
  await flow.confirm();
  expect(prepareGatewayFallback).toHaveBeenCalledOnce();
  fresh.resolve(target("3.0.0"));
  await confirming;
  expect(flow.view()).toMatchObject({ checking: false, title: "Update and restart?" });
  expect(flow.view().target?.versions).toContain("3.0.0");
  expect(startGatewayUpdate).not.toHaveBeenCalled();
  await flow.confirm();
  expect(startGatewayUpdate).toHaveBeenCalledOnce();
});

it.each([
  { answer: async () => null, message: "Couldn’t refresh update status" },
  {
    answer: async () => {
      throw new Error("Status read failed");
    },
    message: "Status read failed",
  },
])("stays with the Mac app when the target can’t be read: $message", async (row) => {
  const { flow, startGatewayUpdate } = start({
    viaNativeApp: true,
    prepareGatewayFallback: row.answer,
  });
  await flow.confirm();
  expect(flow.view().title).toBe("Update Mac app and restart?");
  expect(flow.view().error).toContain(row.message);
  expect(actions(flow)).toEqual(["confirm"]);
  expect(startGatewayUpdate).not.toHaveBeenCalled();
});

it("retries with the target of now, and only when it could be read", async () => {
  const prepareRetry = vi.fn<NonNullable<ConfirmAndStartUpdateParams["prepareRetry"]>>();
  prepareRetry.mockRejectedValueOnce(new Error("Status read failed"));
  prepareRetry.mockResolvedValueOnce(target("3.0.0"));
  const { flow, push, startGatewayUpdate, stopWatching } = start({ prepareRetry });
  await flow.confirm();
  push({ failure: "The update failed." });
  expect(actions(flow)).toEqual(["retry"]);
  push({ failure: "The update failed.", connected: false });
  await flow.retry();
  expect(prepareRetry).not.toHaveBeenCalled();
  push({ failure: "The update failed." });
  await flow.retry();
  expect(flow.view()).toMatchObject({ body: "The update failed.", error: "Status read failed" });
  await flow.retry();
  expect(flow.view().target?.versions).toContain("3.0.0");
  expect(actions(flow)).toEqual(["confirm"]);
  expect(stopWatching).toHaveBeenCalledOnce();
  await flow.confirm();
  expect(startGatewayUpdate).toHaveBeenCalledTimes(2);
});

it("counts an accepted update as started, also when its report comes late", async () => {
  const { flow, push } = start();
  await flow.confirm();
  push({ busy: true });
  await vi.advanceTimersByTimeAsync(4_000);
  expect(flow.view()).toMatchObject({ working: true, body: "Starting update…" });
  push({ busy: true, connected: false });
  expect(flow.view().body).toBe("Reconnecting…");
  push({ run: createUpdateRunFixture() });
  expect(flow.view().run?.status).toBe("running");
});

it("says that an update did not start after four seconds, not before", async () => {
  const { flow } = start();
  await flow.confirm();
  await vi.advanceTimersByTimeAsync(3_999);
  expect(flow.view().working).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(flow.view().working).toBe(false);
  expect(flow.view().body).toContain("The update request went unanswered");
  expect(actions(flow)).toEqual(["retry"]);
});

it.each(["confirm", "retry", "checkStatus"] as const)(
  "closes instead of %s when the page is connected to another gateway",
  async (action) => {
    let current = true;
    const onCheckStatus = vi.fn(async () => true);
    const { flow, push, startGatewayUpdate, closed } = start({
      isCurrentTarget: () => current,
      onCheckStatus,
    });
    if (action !== "confirm") {
      await flow.confirm();
      push({ failure: "The update failed." });
    }
    startGatewayUpdate.mockClear();
    current = false;
    await flow[action]();
    expect(flow.closed()).toBe(true);
    expect(closed).toHaveBeenCalledOnce();
    expect(startGatewayUpdate).not.toHaveBeenCalled();
    expect(onCheckStatus).not.toHaveBeenCalled();
  },
);

it("ignores what arrives after closing", async () => {
  const fresh = createDeferred<ReturnType<typeof target>>();
  const { flow, push, stopWatching, closed } = start({ prepareRetry: () => fresh.promise });
  await flow.confirm();
  push({ failure: "The update failed." });
  const retrying = flow.retry();
  flow.finish();
  flow.finish();
  push({ run: createUpdateRunFixture() });
  fresh.resolve(target("3.0.0"));
  await retrying;
  await vi.advanceTimersByTimeAsync(4_000);
  expect(flow.view().run).toBeNull();
  expect(flow.view().body).toBe("The update failed.");
  expect(stopWatching).toHaveBeenCalledOnce();
  expect(closed).toHaveBeenCalledOnce();
});
