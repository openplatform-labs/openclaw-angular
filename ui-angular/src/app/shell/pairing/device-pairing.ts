import { InjectionToken, type InputSignal, type Type } from "@angular/core";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import type { DevicePairSetupAccess, DevicePairSetupLifecycle } from "@ui/lib/device-pair-setup.ts";

/** What the dialog for a new device shows and may do: `createPanelViews(frame).devicePairing()`. */
export type DevicePairing = {
  readonly open: boolean;
  readonly disconnected: boolean;
  /** Only where a machine can also be added over SSH. */
  readonly sshConfig: RuntimeConfigCapability | undefined;
  readonly lifecycle: DevicePairSetupLifecycle;
  /** Advances while a setup code is shown, for the time that it has left. */
  readonly nowMs: number;
  readonly pendingCount: number;
  /** Makes a new code. Rejects when that fails. */
  readonly refresh: () => Promise<void>;
  readonly setAccess: (access: DevicePairSetupAccess) => Promise<void> | void;
  readonly close: () => void;
  /** Close the dialog and open a page. */
  readonly manageDevices: () => void;
  readonly getApps: () => void;
};

/** The dialog, which brings its own `openclaw-modal-dialog`. It exists only while it is open. */
export type DevicePairingView = { readonly pairing: InputSignal<DevicePairing> };

/** Loaded when somebody connects a device. Port of DevicePairSetup in pages/devices/view-pairing. */
export const DEVICE_PAIRING_VIEW = new InjectionToken<() => Promise<Type<DevicePairingView>>>(
  "DEVICE_PAIRING_VIEW",
  {
    factory: () => () =>
      import("../../pages/devices/pairing/device-pairing-dialog").then(
        (module) => module.DevicePairingDialog,
      ),
  },
);
