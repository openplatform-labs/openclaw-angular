import {
  createIosNativeDeviceSettingsSnapshot,
  createNativeDeviceSettingsSnapshot,
} from "@ui/test-helpers/native-device-settings.ts";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createDeviceUpdates } from "./device-updates";
import { nativeSettings } from "./testing/updates-fixture";

function mount(snapshot: Parameters<typeof nativeSettings>[0]) {
  const native = nativeSettings(snapshot);
  const lifetime = Promise.withResolvers<void>();
  const device = createRoot((dispose) => {
    onTestFinished(dispose);
    return createDeviceUpdates(native.capability, () => ({
      retired: lifetime.promise,
      isCurrent: () => true,
    }));
  });
  return { ...native, ...device, retire: () => lifetime.resolve() };
}

it.each([
  ["without an updater", createIosNativeDeviceSettingsSnapshot()],
  ["before the app answered", null],
])("shows nothing %s", (_name, snapshot) => {
  expect(mount(snapshot).view()).toBeNull();
});

it("follows the updater of the app", () => {
  const snapshot = createNativeDeviceSettingsSnapshot();
  const { view, publish, check, capability } = mount(snapshot);
  expect(view()).toEqual({
    title: "This Mac",
    version: "2026.9.3 (build 42)",
    unavailable: null,
    automatic: { checked: true, saving: false, error: null },
  });
  check();
  expect(capability.checkForUpdates).toHaveBeenCalledOnce();
  publish({
    ...snapshot,
    device: { ...snapshot.device, appVersion: "2026.9.4", appBuild: "43" },
    updates: {
      ...snapshot.updates,
      available: false,
      unavailableReason: "Updater is not bundled",
    },
  });
  expect(view()).toMatchObject({
    version: "2026.9.4 (build 43)",
    unavailable: { reason: "Updater is not bundled" },
  });
});

it("shows the requested value until the app answers, and permits a retry after a failure", async () => {
  const snapshot = createNativeDeviceSettingsSnapshot();
  const { view, setAutomatic, retry, publish, capability } = mount(snapshot);
  const answers: ((error?: Error) => void)[] = [];
  capability.set.mockImplementation(async (_key, _value, onSettled) => {
    answers.push(onSettled ?? (() => undefined));
  });
  void setAutomatic(false);
  expect(view()?.automatic).toEqual({ checked: false, saving: true, error: null });
  void setAutomatic(true);
  expect(capability.set).toHaveBeenCalledOnce();

  answers[0]?.(new Error("Automatic updates could not be saved"));
  await waitForSettled(() =>
    expect(view()?.automatic).toEqual({
      checked: true,
      saving: false,
      error: "Automatic updates could not be saved",
    }),
  );
  const retried = retry();
  expect(view()?.automatic).toEqual({ checked: false, saving: true, error: null });
  publish({ ...snapshot, updates: { ...snapshot.updates, automatic: false } });
  answers[1]?.();
  await retried;
  expect(view()?.automatic).toEqual({ checked: false, saving: false, error: null });
  expect(capability.set.mock.calls.map(([key, value]) => [key, value])).toEqual([
    ["updates.automatic", false],
    ["updates.automatic", false],
  ]);
});

it("drops a pending change when the page moves on, without its late failure", async () => {
  const { view, setAutomatic, capability, retire } = mount(createNativeDeviceSettingsSnapshot());
  let answer: ((error?: Error) => void) | undefined;
  capability.set.mockImplementation(async (_key, _value, onSettled) => {
    answer = onSettled;
  });
  const change = setAutomatic(false);
  retire();
  await change;
  expect(view()?.automatic).toEqual({ checked: true, saving: false, error: null });
  answer?.(new Error("Synthetic late failure"));
  await Promise.resolve();
  flush();
  expect(view()?.automatic.error).toBeNull();
});
