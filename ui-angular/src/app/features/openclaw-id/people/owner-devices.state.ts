import { computed, signal, untracked } from "@angular/core";
import { displayFingerprint, fingerprint } from "@openclaw/openclaw-id-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import {
  approverOf,
  devicesApprovedBy,
  signOwnerDeviceRevocation,
  thisOwnerDevice,
} from "@ui/lib/openclaw-id/owner-devices.ts";
import type {
  OpenClawIdOwnerDevice,
  OpenClawIdPeopleLink,
  OpenClawIdStatusResult,
} from "@ui/lib/openclaw-id/types.ts";
import { openClawIdUiError, type OpenClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { OpenClawIdDialogState } from "../account/dialogs/open-dialog";

export type OwnerDeviceEntry = {
  readonly device: OpenClawIdOwnerDevice;
  readonly isThisBrowser: boolean;
  readonly approver: ReturnType<typeof approverOf>;
};

async function ownerFingerprint({ rootPub }: OpenClawIdPeopleLink): Promise<string | null> {
  try {
    // SAFETY: fingerprint rejects a malformed key, which the catch below turns into null.
    return rootPub ? displayFingerprint(await fingerprint(rootPub as never)) : null;
  } catch {
    return null;
  }
}

/** The browsers and Macs that manage this Claw as its owner, and how one of them loses that. */
export class OwnerDevicesState implements OpenClawIdDialogState {
  readonly #link = signal<OpenClawIdPeopleLink | null>(null);
  readonly #ownPub = signal<string | null>(null);
  readonly #ownerFingerprint = signal<string | null>(null);
  readonly #localOperator = signal(false);
  readonly #remoteOwner = signal(false);
  readonly #busy = signal(false);
  readonly #confirming = signal<string | null>(null);
  readonly #error = signal<OpenClawIdUiError | null>(null);
  #revoking = false;
  #closed = false;

  /** This browser first. */
  readonly devices = computed<readonly OwnerDeviceEntry[]>(() => {
    const devices = this.#link()?.ownerDevices ?? [];
    const own = this.#ownPub();
    return devices
      .map((device) => ({
        device,
        isThisBrowser: device.devicePub === own,
        approver: approverOf(devices, device),
      }))
      .toSorted((left, right) => Number(right.isThisBrowser) - Number(left.isThisBrowser));
  });
  readonly loaded = computed(() => this.#link() !== null);
  /** Only an owner device can take the access of another one. */
  readonly canRevoke = computed(() => this.#ownPub() !== null);
  /** The approval needs the key of this browser on the computer of the Claw … */
  readonly canApprove = computed(() => this.#localOperator() && this.canRevoke());
  /** … or the page of the loader for an owner who comes through the remote access. */
  readonly remoteOwner = this.#remoteOwner.asReadonly();
  readonly ownerFingerprint = this.#ownerFingerprint.asReadonly();
  readonly busy = this.#busy.asReadonly();
  readonly error = this.#error.asReadonly();
  /** The device whose removal the person is asked about. */
  readonly confirming = this.#confirming.asReadonly();
  /** The devices that would lose their access with it. */
  readonly alsoRevoked = computed(() => {
    const devices = this.#link()?.ownerDevices ?? [];
    const device = devices.find(({ devicePub }) => devicePub === this.#confirming());
    return device ? devicesApprovedBy(devices, device) : [];
  });

  constructor(
    private readonly client: GatewayBrowserClient,
    private readonly finish: (value: undefined) => void,
    private readonly approveDevice: () => void,
  ) {}

  /** Closes the rows of these devices before they leave the list. The view sets it. */
  collapse: (devicePubs: readonly string[]) => Promise<void> = () => Promise.resolve();

  start(): void {
    void this.#refresh();
  }

  close(): void {
    this.#closed = true;
  }

  leave(): void {
    this.finish(undefined);
  }

  approveNewDevice(): void {
    this.finish(undefined);
    this.approveDevice();
  }

  confirm(devicePub: string | null): void {
    this.#confirming.set(devicePub);
  }

  async revoke(device: OpenClawIdOwnerDevice): Promise<void> {
    const link = untracked(this.#link);
    if (!link || this.#revoking) {
      return;
    }
    this.#revoking = true;
    this.#busy.set(true);
    this.#error.set(null);
    try {
      const statement = await signOwnerDeviceRevocation(link, device);
      await this.client.request("openclawId.authority", { action: "submit", statement });
    } catch (failure) {
      if (!this.#closed) {
        showToast({ severity: "error", message: openClawIdUiError(failure, "remove").message });
      }
    } finally {
      await this.#refresh();
      this.#revoking = false;
      this.#busy.set(false);
    }
  }

  async #refresh(): Promise<void> {
    try {
      const [{ link }, status] = await Promise.all([
        this.client.request<{ link: OpenClawIdPeopleLink }>("openclawId.people", {}),
        this.client.request<OpenClawIdStatusResult>("openclawId.status", {}),
      ]);
      const own = await thisOwnerDevice(link).catch(() => undefined);
      const rootFingerprint = await ownerFingerprint(link);
      const remaining = new Set(link.ownerDevices?.map(({ devicePub }) => devicePub));
      if (this.#revoking && !this.#closed) {
        await this.collapse(
          untracked(this.devices)
            .map(({ device }) => device.devicePub)
            .filter((devicePub) => !remaining.has(devicePub)),
        );
      }
      this.#localOperator.set(status.channel === "local_operator" && link.linked);
      this.#remoteOwner.set(status.channel === "tunnel" && status.owner === true && link.linked);
      this.#ownPub.set(own?.devicePub ?? null);
      this.#ownerFingerprint.set(rootFingerprint);
      this.#link.set(link);
      this.#confirming.update((devicePub) =>
        devicePub !== null && remaining.has(devicePub) ? devicePub : null,
      );
    } catch (failure) {
      this.#error.set(openClawIdUiError(failure, "devices"));
    }
  }
}
