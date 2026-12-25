import { computed, signal } from "@angular/core";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import type { OwnerApproval } from "@ui/lib/openclaw-id/owner-approval.ts";
import { openClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { OpenClawIdDialogState } from "../account/dialogs/open-dialog";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

export type OwnerApprovalDecision = Parameters<OwnerApproval["decide"]>;

const NOTHING: ReturnType<OwnerApproval["read"]> = { requests: [], error: null, ready: false };

/** The requests of new devices that this browser, as an owner device, can decide. */
export class OwnerApprovalState implements OpenClawIdDialogState {
  /** The owner changes its requests in place. */
  readonly #revision = signal(0);
  #closed = false;
  #stop: (() => unknown) | undefined;

  readonly #current = computed(() => {
    this.#revision();
    return { ...(this.owner?.read() ?? NOTHING) };
  });
  /** False when this browser holds no owner key, so that it cannot approve anything. */
  readonly available: boolean;
  readonly requests = computed(() => this.#current().requests);
  readonly hostname = computed(() => this.#current().hostname ?? "");
  readonly error = computed(() => {
    const { error } = this.#current();
    return error ? openClawIdUiError(error, "approvalRead") : null;
  });
  /** An approval with an unknown outcome is checked in the list of devices, not repeated. */
  readonly canRetry = computed(() => !this.requests().some(({ uncertain }) => uncertain));
  readonly empty = computed(() => this.available && !this.error() && this.requests().length === 0);

  constructor(
    private readonly owner: OwnerApproval | undefined,
    private readonly finish: (value: undefined) => void,
    private readonly onDevices: () => void,
  ) {
    this.available = owner !== undefined;
  }

  start(): void {
    this.#stop = this.owner?.subscribe(() => this.#revision.update((value) => value + 1));
  }

  close(): void {
    this.#closed = true;
    this.#stop?.();
  }

  leave(): void {
    this.finish(undefined);
  }

  retry(): void {
    this.owner?.retry();
  }

  /** Goes on to the list of owner devices. */
  openDevices(): void {
    this.finish(undefined);
    this.onDevices();
  }

  async decide(...decision: OwnerApprovalDecision): Promise<void> {
    const outcome = await this.owner?.decide(...decision);
    if (!outcome || this.#closed) {
      return;
    }
    const [, approve] = decision;
    let message = openClawIdUiError(outcome.error, "approval").message;
    if (!approve) {
      message = t("openclawId.approvalDenyUnconfirmed");
    } else if (outcome.uncertain) {
      message = outcome.member
        ? t("openclawId.approvalMemberUncertain", { member: outcome.member.name })
        : t("openclawId.error_approval");
    }
    showToast({ severity: "error", message });
  }
}
