import { computed, signal, untracked } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { signedMembership } from "@ui/lib/openclaw-id/signed-membership.ts";
import { openClawIdErrorCode } from "@ui/lib/openclaw-id/ui-error.ts";

export type PendingDevice = {
  readonly operationId: string;
  readonly code: string;
  readonly expiresAtMs: number;
  readonly role: "owner" | "member";
  readonly accountId?: string;
};

export type EnrollmentStep =
  | "loading"
  | "empty"
  | "approved"
  | "denied"
  | "readError"
  | "approvalError"
  | "waitingForDevice"
  | "expired";

type Decision = { readonly device: PendingDevice; readonly deny: boolean };

export type EnrollmentReviewOptions = {
  readonly gateway: ApplicationGateway;
  readonly client: GatewayBrowserClient;
  /** Whether the connection that the review belongs to is still the one in use. */
  readonly current: () => boolean;
  /** Reads again when the Gateway announces a change. */
  readonly live?: boolean;
};

function sameRequest(left: PendingDevice, right: PendingDevice): boolean {
  return (
    left.operationId === right.operationId &&
    left.code === right.code &&
    left.role === right.role &&
    left.accountId === right.accountId &&
    left.expiresAtMs === right.expiresAtMs
  );
}

function isComplete(device: PendingDevice): boolean {
  return (
    (device.role === "owner" || (device.role === "member" && Boolean(device.accountId?.trim()))) &&
    Boolean(device.code) &&
    Boolean(device.operationId) &&
    Number.isFinite(device.expiresAtMs)
  );
}

/**
 * The one device that waits for approval on this Claw. The consent counts for exactly the request
 * on screen, and nothing about a request stays once it was decided, replaced or has expired.
 */
export class EnrollmentReviewState {
  readonly #view = signal<PendingDevice | EnrollmentStep>("loading");
  readonly #confirmed = signal(false);
  readonly #approveAgain = signal<string | null>(null);
  #active = false;
  #changed = false;
  #closed = false;
  #expiry: ReturnType<typeof setTimeout> | undefined;
  #stop: (() => unknown) | undefined;

  readonly device = computed(() => {
    const view = this.#view();
    return typeof view === "object" ? view : null;
  });
  readonly step = computed(() => {
    const view = this.#view();
    return typeof view === "string" ? view : null;
  });
  readonly failed = computed(() => {
    const step = this.step();
    return step === "readError" || step === "approvalError";
  });
  readonly busy = computed(() => {
    const step = this.step();
    return step === "loading" || step === "waitingForDevice";
  });
  /** The person has compared the code on both devices. */
  readonly confirmed = this.#confirmed.asReadonly();
  /** The approval of this very request ran out before the device took it. */
  readonly approveAgain = computed(() => {
    const device = this.device();
    return device !== null && this.#approveAgain() === device.operationId;
  });

  constructor(private readonly options: EnrollmentReviewOptions) {}

  start(): void {
    if (this.options.live) {
      this.#stop = this.options.gateway.subscribeEvents(({ event, payload }) => {
        if (
          event !== "openclawId.people.changed" ||
          asNullableRecord(payload)?.["activityOnly"] === true
        ) {
          return;
        }
        if (this.#active) {
          this.#changed = true;
        } else {
          void this.#update(null, true);
        }
      });
    }
    void this.#update(null);
  }

  close(): void {
    this.#closed = true;
    this.#stop?.();
    this.#cancelExpiry();
    this.#view.set("loading");
  }

  confirm(given: boolean): void {
    this.#confirmed.set(given && untracked(this.device) !== null);
  }

  refresh(): Promise<void> {
    return this.#update(null);
  }

  approve(device: PendingDevice): Promise<void> {
    return this.#update({ device, deny: false });
  }

  deny(device: PendingDevice): Promise<void> {
    return this.#update({ device, deny: true });
  }

  #retired(): boolean {
    return this.#closed || !this.options.current();
  }

  #cancelExpiry(): void {
    clearTimeout(this.#expiry);
    this.#expiry = undefined;
  }

  #expire(): void {
    this.#view.set("expired");
  }

  /** Reads the waiting request, or decides one. `background` keeps the request that is on screen. */
  async #update(decision: Decision | null, background = false): Promise<void> {
    if (this.#active || this.#retired()) {
      return;
    }
    const shown = untracked(this.device);
    if (
      decision &&
      (decision.device !== shown || (!decision.deny && !untracked(this.#confirmed)))
    ) {
      return;
    }
    const previous = background ? shown : null;
    if (!previous) {
      this.#cancelExpiry();
    }
    if (decision && decision.device.expiresAtMs <= Date.now()) {
      this.#expire();
      return;
    }
    this.#active = true;
    if (!background) {
      this.#approveAgain.set(null);
    }
    if (!previous) {
      this.#confirmed.set(false);
      this.#view.set(decision && !decision.deny ? "waitingForDevice" : "loading");
    }
    try {
      await (decision ? this.#decide(decision) : this.#read(previous));
    } catch (error) {
      if (decision && openClawIdErrorCode(error) === "approval_expired") {
        this.#approveAgain.set(decision.device.operationId);
        this.#changed = true;
      } else if (!this.#retired()) {
        this.#cancelExpiry();
        this.#confirmed.set(false);
        this.#view.set(decision ? "approvalError" : "readError");
      }
    } finally {
      this.#active = false;
      if (this.#changed && !this.#closed) {
        this.#changed = false;
        void this.#update(null, true);
      }
    }
  }

  async #decide({ device, deny }: Decision): Promise<void> {
    const { client } = this.options;
    const { ok } = await signedMembership<{ ok: boolean }>(
      client.request.bind(client),
      "openclawId.enrollment.approve",
      { operationId: device.operationId, code: device.code, ...(deny ? { deny: true } : {}) },
    );
    if (!this.#retired()) {
      this.#view.set(ok ? (deny ? "denied" : "approved") : "approvalError");
    }
  }

  async #read(previous: PendingDevice | null): Promise<void> {
    const { pending: next } = await this.options.client.request<{
      pending: PendingDevice | null;
    }>("openclawId.enrollment.pending", {});
    if (this.#retired()) {
      return;
    }
    if (
      previous &&
      next &&
      previous === untracked(this.device) &&
      sameRequest(previous, next) &&
      next.expiresAtMs > Date.now()
    ) {
      return;
    }
    this.#cancelExpiry();
    this.#confirmed.set(false);
    if (!next) {
      this.#view.set("empty");
    } else if (!isComplete(next)) {
      this.#view.set("readError");
    } else if (next.expiresAtMs <= Date.now()) {
      this.#expire();
    } else {
      this.#view.set(next);
      this.#expiry = setTimeout(() => this.#expire(), next.expiresAtMs - Date.now());
    }
  }
}
