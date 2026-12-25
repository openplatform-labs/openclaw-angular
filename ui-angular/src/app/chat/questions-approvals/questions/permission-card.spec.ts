import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { NodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import {
  createNativeDeviceSettingsCapability,
  type NativeDeviceSettingsCapability,
} from "@ui/app/native-device-settings.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createPermissionCard, type PermissionCardProps } from "./permission-card";

const TRY_AGAIN = "Try again";

function mountCard(
  request: NodePermissionRequest,
  native: NativeDeviceSettingsCapability | null,
  onRetry?: (message: string) => void,
) {
  const props = signal<PermissionCardProps>({ request, onRetry });
  const card = runInInjectionContext(createPageInjector(), () =>
    createPermissionCard({ props, native }),
  );
  TestBed.tick();
  return card;
}

type Entry = ReturnType<
  typeof createNativeDeviceSettingsSnapshot
>["permissions"]["entries"][number];

function fixture(state: NodePermissionRequest["state"], ids = ["screenRecording"]) {
  const snapshot = createNativeDeviceSettingsSnapshot();
  snapshot.device.nodeId = "node-mac";
  snapshot.revision = 1;
  const setEntries = (entries: readonly [string, Entry["status"], Entry["state"]?][]) => {
    snapshot.permissions.entries = entries.map(([id, status, entryState]) => ({
      // SAFETY: the tests name permissions of the operating system only.
      id: id as Entry["id"],
      status,
      state: entryState,
    }));
  };
  setEntries(
    ids
      .filter((id) => id !== "computerControl" && id !== "cameraEnabled")
      .map((id) => [
        id,
        state === "not-determined" ? "notDetermined" : state === "denied" ? "denied" : "granted",
        state,
      ]),
  );
  if (ids.includes("computerControl")) {
    snapshot.capabilities.computerControlEnabled = false;
  }
  const post = vi.fn<(message: { type: string }) => Promise<unknown>>().mockResolvedValue(snapshot);
  vi.stubGlobal("webkit", { messageHandlers: { openclawDeviceSettings: { postMessage: post } } });
  vi.stubGlobal("__OPENCLAW_NATIVE_DEVICE_SETTINGS__", snapshot);
  const native = createNativeDeviceSettingsCapability();
  if (!native) {
    throw new Error("The native app is not there");
  }
  onTestFinished(() => native.dispose());
  const request: NodePermissionRequest = {
    nodeId: "node-mac",
    nodeName: "Example Mac",
    command: "screen.capture",
    capabilities: ids,
    state,
  };
  const retry = vi.fn();
  const card = mountCard(request, native, retry);
  const publish = () => {
    snapshot.revision = (snapshot.revision ?? 0) + 1;
    window.dispatchEvent(
      new CustomEvent("openclaw:native-device-settings-changed", { detail: snapshot }),
    );
    TestBed.tick();
  };
  return {
    card,
    native,
    post,
    retry,
    request,
    snapshot,
    publish,
    label: () => card.view().action?.label,
    permissions(...entries: Parameters<typeof setEntries>[0]) {
      setEntries(entries);
      publish();
    },
    async resolve(label: string, capabilities = ids, nextState = state) {
      expect(card.view().action).toEqual({ kind: "grant", label, disabled: false });
      const running = card.run();
      expect(card.view().action?.disabled).toBe(true);
      await running;
      expect(post).toHaveBeenCalledWith({
        type: "resolve-permission",
        request: { ...request, capabilities, state: nextState },
      });
      expect(card.view().action?.disabled).toBe(false);
      expect(card.view().action?.label).not.toBe(TRY_AGAIN);
    },
  };
}

/** Port of ui/src/pages/chat/components/chat-permission-card.test.tsx. */
describe("permission card", () => {
  it("stays blocked until both the switch of the app and the system allow it", async () => {
    const f = fixture("disabled-in-openclaw", [
      "computerControl",
      "accessibility",
      "screenRecording",
    ]);
    f.permissions(["accessibility", "notDetermined"], ["screenRecording", "notDetermined"]);
    await f.resolve("Enable Computer control", ["computerControl"]);
    expect(f.card.view().following).toBe(
      "Then grant the remaining permissions: Accessibility, Screen Recording.",
    );
    f.snapshot.capabilities.computerControlEnabled = true;
    f.publish();
    await f.resolve(
      "Grant Accessibility, Screen Recording",
      ["accessibility", "screenRecording"],
      "not-determined",
    );
    expect(f.card.view().following).toBeUndefined();
    f.permissions(
      ["accessibility", "granted", "stale-grant"],
      ["screenRecording", "granted", "restart-required"],
    );
    await f.resolve("Open System Settings", ["accessibility"], "stale-grant");
    f.permissions(["accessibility", "granted"], ["screenRecording", "granted", "restart-required"]);
    await f.resolve("Relaunch OpenClaw", ["screenRecording"], "restart-required");
    f.permissions(["accessibility", "granted"], ["screenRecording", "granted"]);
    expect(f.card.view().action).toEqual({ kind: "retry", label: TRY_AGAIN, disabled: false });
    await f.card.run();
    expect(f.retry).toHaveBeenCalledExactlyOnceWith(
      "I granted Computer control, Accessibility, Screen Recording, try again.",
    );
  });

  it("opens the settings for a denied location while OpenClaw has it switched off", async () => {
    const f = fixture("disabled-in-openclaw", ["location"]);
    f.snapshot.permissions.location.mode = "off";
    f.permissions(["location", "denied", "denied"]);
    await f.resolve("Open System Settings", ["location"], "denied");
    f.permissions(["location", "granted"]);
    expect(f.label()).toBe("Enable Location");
    f.snapshot.permissions.location.mode = "whileUsing";
    f.publish();
    expect(f.label()).toBe(TRY_AGAIN);
  });

  it.each([false, true])("tells the camera switch from the right to record (%s)", (capture) => {
    const f = fixture("disabled-in-openclaw", ["cameraEnabled", ...(capture ? ["camera"] : [])]);
    f.snapshot.capabilities.cameraEnabled = false;
    f.permissions(["camera", "granted"]);
    expect(f.label()).not.toBe(TRY_AGAIN);
    f.snapshot.capabilities.cameraEnabled = true;
    f.permissions(["camera", "notDetermined"]);
    expect(f.label() === TRY_AGAIN).toBe(!capture);
    f.permissions(["camera", "granted"]);
    expect(f.label()).toBe(TRY_AGAIN);
  });

  it("sends the user to the app on another device, and never acts for it", async () => {
    const f = fixture("denied");
    f.snapshot.device.nodeId = "other-node";
    f.publish();
    expect(f.card.view().guidance).toContain("Settings → This Mac → Permissions");
    expect(f.card.view().action).toBeUndefined();
    await f.card.run();
    await expect(f.native.resolvePermission?.(f.request)).rejects.toThrow("another device");
    expect(f.post).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "resolve-permission" }),
    );
  });

  it("shows a failure, clears it for the next try, and waits for the access itself", async () => {
    const f = fixture("denied");
    const failed = Promise.withResolvers<void>();
    const retried = Promise.withResolvers<void>();
    f.post.mockImplementationOnce(() => failed.promise);
    const first = f.card.run();
    expect(f.card.view().action?.disabled).toBe(true);
    failed.reject(new Error("Permission request was cancelled"));
    await first;
    expect(f.card.view()).toMatchObject({
      error: "Permission request was cancelled",
      action: { disabled: false },
    });
    f.post.mockImplementationOnce(() => retried.promise);
    const second = f.card.run();
    expect(f.card.view().error).toBeUndefined();
    retried.resolve();
    await second;
    expect(f.card.view()).toMatchObject({ error: undefined, action: { kind: "grant" } });
  });

  it.each([
    { outcome: "denied", label: "Open System Settings" },
    { outcome: "restart-required", label: "Relaunch OpenClaw" },
    { outcome: "granted", label: TRY_AGAIN },
  ] as const)("follows what the app reports after a try: $outcome", async ({ outcome, label }) => {
    const f = fixture("not-determined");
    f.post.mockImplementation(async (message) => {
      if (message.type === "resolve-permission") {
        f.snapshot.permissions.entries = [
          outcome === "granted"
            ? { id: "screenRecording", status: "granted" }
            : { id: "screenRecording", status: "denied", state: outcome },
        ];
        if (outcome === "granted") {
          throw new Error("Native grant request ended");
        }
        return null;
      }
      f.publish();
      return f.snapshot;
    });
    expect(f.label()).toBe("Grant Screen Recording");
    await f.card.run();
    await vi.waitFor(() => expect(f.label()).toBe(label));
  });

  it("names the app on the Mac in a browser", () => {
    const card = mountCard(
      {
        nodeId: "remote",
        command: "screen.capture",
        capabilities: ["screenRecording", "unknownThing"],
        state: "denied",
      },
      null,
    );
    expect(card.view()).toMatchObject({
      title: "Grant Screen Recording, unknownThing",
      neededOn: expect.stringContaining("remote"),
      guidance: expect.stringContaining("Settings → This Mac → Permissions"),
      action: undefined,
    });
  });
});
