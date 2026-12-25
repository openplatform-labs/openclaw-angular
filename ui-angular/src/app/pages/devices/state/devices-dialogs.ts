import { inject } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import {
  rejectDevicePairing,
  rejectNodePairingRequest,
  removeInventoryEntry,
  removeStaleInventoryEntries,
  renameDevice,
  revokeDeviceToken,
  type DevicesPageDataState,
  type InventoryRemovalRequest,
  type RotatedDeviceTokenOutcome,
  type rotateDeviceToken,
} from "@ui/lib/nodes/page-operations.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ConfirmDialogOptions } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { SecretRevealService } from "../../../core/dialogs/secret-reveal.service";
import { ToastService } from "../../../core/toasts/toast.service";

registerEnglishCatalog(registerDevicesEnglish);

export type DeviceRef = { id: string; name: string; operatorLabel?: string };

export type DevicesDialogHost = {
  /** Connected with pairing access. Tracked by open dialogs. */
  canManagePairing: () => boolean;
  /** Connected with admin access to a config that can be changed. Tracked by open dialogs. */
  canEditSsh: () => boolean;
  gatewayClient: () => GatewayBrowserClient | null;
  gatewayUrl: () => string;
  runPageTask: <T>(task: (state: DevicesPageDataState) => T | Promise<T>) => Promise<T>;
  runInventoryTask: (task: (state: DevicesPageDataState) => Promise<unknown>) => Promise<void>;
  rotateDevice: (
    params: Parameters<typeof rotateDeviceToken>[1],
  ) => Promise<RotatedDeviceTokenOutcome | null>;
};

/** Prompts of the devices page. One at a time; `cancel` withdraws it. */
export class DevicesDialogs {
  readonly #dialogs = inject(DialogService);
  readonly #toasts = inject(ToastService);
  readonly #reveals = inject(SecretRevealService);
  readonly #host: DevicesDialogHost;
  #pending: AbortController | null = null;

  constructor(host: DevicesDialogHost) {
    this.#host = host;
  }

  cancel(): void {
    this.#pending?.abort();
    this.#pending = null;
  }

  async editAlias(device: DeviceRef): Promise<void> {
    const host = this.#host;
    if (!host.canManagePairing() || this.#pending) {
      return;
    }
    const controller = this.#open();
    try {
      await this.#dialogs.input({
        signal: controller.signal,
        title: t("devices.inventory.renameTitle", { name: device.name }),
        label: t("devices.inventory.renamePrompt"),
        defaultValue: device.operatorLabel ?? "",
        requireValue: true,
        requireChange: true,
        canSubmit: host.canManagePairing,
        submit: async (label) =>
          host.canManagePairing()
            ? host.runPageTask((state) => renameDevice(state, { deviceId: device.id, label }))
            : t("devices.readOnly.pairingRequired"),
      });
    } catch {
      if (!controller.signal.aborted) {
        this.#toasts.show({
          message: t("devices.errors.editor.title"),
          description: t("devices.errors.editor.description"),
          severity: "error",
        });
      }
    } finally {
      this.#close(controller);
    }
  }

  removeEntry(entry: InventoryRemovalRequest): Promise<void> {
    return this.#confirmDestructive(
      {
        title: t("devices.inventory.removePromptTitle", { name: entry.name }),
        message: t("devices.inventory.removePromptBody"),
        details: t("devices.inventory.deviceId", { id: entry.id }),
        confirmLabel: t("devices.inventory.remove"),
      },
      () => this.#host.runInventoryTask((state) => removeInventoryEntry(state, entry)),
    );
  }

  removeStale(entries: InventoryRemovalRequest[]): Promise<void> {
    if (entries.length === 0) {
      return Promise.resolve();
    }
    return this.#confirmDestructive(
      {
        title: t(
          entries.length === 1
            ? "devices.inventory.removeStalePromptTitleOne"
            : "devices.inventory.removeStalePromptTitle",
          { count: String(entries.length) },
        ),
        message: t("devices.inventory.removeStalePromptBody"),
        confirmLabel: t("devices.inventory.remove"),
      },
      () => this.#host.runInventoryTask((state) => removeStaleInventoryEntries(state, entries)),
    );
  }

  rejectPairing(target: "device" | "node", requestId: string): Promise<void> {
    return this.#confirmDestructive(
      {
        title: t(
          target === "device"
            ? "devices.inventory.rejectDevicePromptTitle"
            : "devices.inventory.rejectNodePromptTitle",
        ),
        message: t("devices.inventory.rejectPromptBody"),
        confirmLabel: t("devices.inventory.reject"),
      },
      () =>
        this.#host.runPageTask((state) =>
          target === "device"
            ? rejectDevicePairing(state, requestId)
            : rejectNodePairingRequest(state, requestId),
        ),
    );
  }

  revokeToken(device: DeviceRef, role: string): Promise<void> {
    return this.#confirmDestructive(
      {
        title:
          device.name === device.id
            ? t("devices.inventory.revokePromptTitle", { role })
            : t("devices.inventory.revokeNamedPromptTitle", { name: device.name }),
        message: t("devices.inventory.revokePromptBody"),
        details: t("devices.inventory.deviceId", { id: device.id }),
        confirmLabel: t("devices.inventory.revoke"),
      },
      () =>
        this.#host.runInventoryTask((state) =>
          revokeDeviceToken(state, {
            deviceId: device.id,
            gatewayUrl: this.#host.gatewayUrl(),
            role,
          }),
        ),
    );
  }

  /** The old token is already invalid, so the outcome is shown even after a reconnect. */
  async rotateToken(device: DeviceRef, role: string): Promise<void> {
    const host = this.#host;
    if (!host.canManagePairing()) {
      return;
    }
    const outcome = await host.rotateDevice({
      deviceId: device.id,
      gatewayUrl: host.gatewayUrl(),
      role,
    });
    if (outcome?.delivery === "in-band") {
      await this.#reveals.show({
        title: t("devices.inventory.rotatePromptTitle", { role }),
        message: t("devices.inventory.rotatePromptBody"),
        secret: outcome.token,
        acknowledgeLabel: t("devices.inventory.rotateAcknowledge"),
        dismissHint: t("devices.inventory.rotateDismissHint"),
      });
    } else if (outcome) {
      await this.#reveals.show({
        title: t("devices.inventory.rotateWithheldTitle", { device: device.name }),
        message: t("devices.inventory.rotateWithheldNext"),
        callout: t("devices.inventory.rotateWithheldException"),
        acknowledgeLabel: t("common.close"),
        note: t("devices.inventory.rotateWithheldNote"),
      });
    }
  }

  async confirmSshRemoval(name: string): Promise<boolean> {
    const host = this.#host;
    if (!host.canEditSsh() || this.#pending) {
      return false;
    }
    const client = host.gatewayClient();
    const confirmed = await this.#confirm({
      title: t("devices.ssh.removeTitle", { name }),
      message: t("devices.ssh.removeHint"),
      confirmLabel: t("devices.inventory.remove"),
      canConfirm: host.canEditSsh,
    });
    return confirmed && client === host.gatewayClient();
  }

  async confirmExecApprovalsDiscard(): Promise<boolean> {
    return (
      !this.#pending &&
      this.#confirm({
        title: t("devices.execApprovals.discardPromptTitle"),
        message: t("devices.execApprovals.discardPromptBody"),
        confirmLabel: t("devices.execApprovals.discardConfirm"),
      })
    );
  }

  async #confirmDestructive(
    prompt: Pick<ConfirmDialogOptions, "title" | "message" | "details" | "confirmLabel">,
    run: () => Promise<unknown>,
  ): Promise<void> {
    const host = this.#host;
    if (!host.canManagePairing() || this.#pending) {
      return;
    }
    const client = host.gatewayClient();
    const confirmed = await this.#confirm({ ...prompt, canConfirm: host.canManagePairing });
    if (confirmed && client === host.gatewayClient() && host.canManagePairing()) {
      await run();
    }
  }

  async #confirm(prompt: ConfirmDialogOptions): Promise<boolean> {
    const controller = this.#open();
    try {
      const confirmed = await this.#dialogs.confirm({
        ...prompt,
        danger: true,
        signal: controller.signal,
      });
      return confirmed && !controller.signal.aborted;
    } finally {
      this.#close(controller);
    }
  }

  #open(): AbortController {
    return (this.#pending = new AbortController());
  }

  #close(controller: AbortController): void {
    if (this.#pending === controller) {
      this.#pending = null;
    }
  }
}
