import { MediaDevices } from "./media-devices";
import type { ConfigPageProps } from "./config-props";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  mediaDevice,
  renderAppearancePart,
  required,
  selectedValue,
  selectValue,
} from "./testing/appearance-fixture";

type Device = ConfigPageProps["camera"];
const device = (state: Partial<Device> = {}): Device => ({ ...mediaDevice(), ...state });
const press = (target: Element, init: MouseEventInit) =>
  target.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, ...init }));
const items = (select: Element) =>
  [...select.querySelectorAll("cds-select-item")].map((item) => item.textContent?.trim());

it("names the devices, and asks for no access that it has", () => {
  const { element, props, row } = renderAppearancePart(MediaDevices, {
    microphone: device({
      devices: [{ deviceId: "mic-1", label: "Desk Mic" }],
      selectedDeviceId: "mic-1",
    }),
    camera: device({
      devices: [{ deviceId: "camera-1", label: "Desk Camera" }],
      selectedDeviceId: "camera-1",
    }),
  });
  const microphone = required(element, "[data-settings-microphone]");
  const camera = required(element, "[data-settings-camera]");
  expect(row("local.realtimeTalkInputDeviceId").textContent).toContain("Microphone input");
  expect(row("local.realtimeTalkVideoDeviceId").textContent).toContain("Camera");
  expect(items(camera)).toEqual(["System default", "Desk Camera"]);
  expect([selectedValue(microphone), selectedValue(camera)]).toEqual(["mic-1", "camera-1"]);
  press(microphone, { button: 0 });
  press(camera, { button: 0 });
  expect(props().onMicrophoneRefresh).not.toHaveBeenCalled();
  expect(props().onCameraRefresh).not.toHaveBeenCalled();
});

it.each([
  { kind: "microphone", devices: [{ deviceId: "anonymous", label: "Microphone 1" }], key: null },
  { kind: "microphone", devices: [], key: "ArrowDown" },
  { kind: "camera", devices: [], key: null, discovery: new Promise<string | null>(() => {}) },
] as const)("requests $kind access once, with $key", ({ kind, devices, key, ...rest }) => {
  const { element, props } = renderAppearancePart(MediaDevices, {
    [kind]: device({ devices: [...devices], permissionRequired: true, ...rest }),
  });
  const refresh = kind === "camera" ? props().onCameraRefresh : props().onMicrophoneRefresh;
  const select = required(element, `[data-settings-${kind}]`);
  press(select, { button: 2 });
  expect(refresh).not.toHaveBeenCalled();
  if (key) {
    select.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  } else {
    press(select, { button: 0 });
  }
  expect(refresh).toHaveBeenCalledOnce();
  select.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
  select.dispatchEvent(new KeyboardEvent("keydown", { key: "F4", bubbles: true }));
  expect(refresh).toHaveBeenCalledOnce();
});

it("shows a camera at once, and goes back with the reason when it does not start", async () => {
  const start = Promise.withResolvers<void>();
  const devices = [
    { deviceId: "a", label: "Desk Camera" },
    { deviceId: "b", label: "Phone Camera" },
  ];
  const { element, row, update } = renderAppearancePart(MediaDevices, {
    camera: device({ devices, selectedDeviceId: "a" }),
    onCameraSelect: vi.fn(() => start.promise),
  });
  const camera = required(element, "[data-settings-camera]");
  selectValue(camera, "b");
  expect(selectedValue(camera)).toBe("b");
  update({ camera: device({ devices, selectedDeviceId: "a", selection: start.promise }) });
  expect(selectedValue(camera)).toBe("b");
  start.reject(new Error("The camera is busy"));
  await waitForSettled(() => expect(selectedValue(camera)).toBe("a"));
  await waitForSettled(() =>
    expect(required(row("local.realtimeTalkVideoDeviceId"), '[role="alert"]').textContent).toBe(
      "The camera is busy",
    ),
  );
});

it("keeps a stored device that is not plugged in, and says when there is none", async () => {
  const { element, row, update } = renderAppearancePart(MediaDevices, {
    microphone: device({
      devices: [{ deviceId: "mic-1", label: "Desk Mic" }],
      selectedDeviceId: "gone",
    }),
  });
  const microphone = required(element, "[data-settings-microphone]");
  expect(items(microphone)).toEqual(["System default", "Desk Mic", "Microphone 2"]);
  expect(selectedValue(microphone)).toBe("gone");
  expect(row("local.realtimeTalkVideoDeviceId").textContent).toContain(
    "No additional cameras found",
  );
  update({ camera: device({ discovery: Promise.resolve("Camera access is blocked") }) });
  await waitForSettled(() => {
    flush();
    expect(required(row("local.realtimeTalkVideoDeviceId"), '[role="alert"]').textContent).toBe(
      "Camera access is blocked",
    );
  });
});
