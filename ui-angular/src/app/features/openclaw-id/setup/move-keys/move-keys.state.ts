import { computed, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import {
  cancelRebind,
  commitRebind,
  prepareRebind,
  type RebindCommitResult,
  type RebindPlan,
  type RebindRefusal,
} from "@ui/lib/openclaw-id/rebind.ts";
import type { OpenClawIdSignedIn } from "@ui/lib/openclaw-id/types.ts";
import { openClawIdUiError, type OpenClawIdUiError } from "@ui/lib/openclaw-id/ui-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type { OpenClawIdDialogState } from "../../account/dialogs/open-dialog";
import {
  guardOpenClawIdAccount,
  subscribeOpenClawIdAccount,
} from "../../account/substitutes/account";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

export type MoveKeysTarget = {
  readonly client: GatewayBrowserClient;
  readonly signedIn: OpenClawIdSignedIn;
  readonly hostname: string;
};

export const REBIND_SERVICES = {
  prepare: prepareRebind,
  commit: commitRebind,
  cancel: cancelRebind,
};

function refusalMessage(refusal: RebindRefusal, hostname: string): string {
  switch (refusal.code) {
    case "bad_kit":
      return t("openclawId.moveKeysBadKit");
    case "wrong_kit":
      return t("openclawId.moveKeysWrongKit", { fp: refusal.kitRoot, host: hostname });
    case "published_unverifiable":
      return t("openclawId.moveKeysUnverifiable");
    case "published_unavailable":
    case "binding_seq_too_low":
      return t("openclawId.moveKeysUnavailable");
  }
}

function reportMoved(result: RebindCommitResult): void {
  const message = t("openclawId.moveKeysDone");
  showToast(
    result.followUpError === undefined
      ? { severity: "success", message }
      : {
          severity: "warning",
          message,
          description: t("openclawId.moveKeysFollowUpFailed", { command: result.nextStep }),
        },
  );
}

/**
 * Gives this Claw new keys, signed with the recovery code. The code is kept until it was checked,
 * and never past a change of the account, the end of the feature or the end of the dialog. A move
 * that was sent is waited for in any case.
 */
export class MoveKeysState implements OpenClawIdDialogState {
  readonly #code = signal("");
  readonly #plan = signal<RebindPlan | null>(null);
  readonly #busy = signal(false);
  readonly #refused = signal<string | null>(null);
  readonly #error = signal<OpenClawIdUiError | null>(null);
  readonly #assertAccount: () => void;
  #committing = false;
  /** The account changed or the feature ended. Nothing new starts. */
  #retired = false;
  #closed = false;
  #unsubscribe: (() => void) | undefined;

  readonly code = this.#code.asReadonly();
  /** The old and the new keys, to compare before the move. */
  readonly plan = this.#plan.asReadonly();
  readonly busy = this.#busy.asReadonly();
  readonly refused = this.#refused.asReadonly();
  readonly error = this.#error.asReadonly();
  readonly canCheck = computed(() => !this.#busy() && Boolean(this.#code().trim()));

  constructor(
    readonly target: MoveKeysTarget,
    private readonly finish: (moved: boolean) => void,
    private readonly feature: AbortSignal,
    private readonly services: typeof REBIND_SERVICES = REBIND_SERVICES,
  ) {
    this.#assertAccount = guardOpenClawIdAccount(target.signedIn);
  }

  start(): void {
    this.#unsubscribe = subscribeOpenClawIdAccount(() => {
      try {
        this.#assertAccount();
      } catch {
        this.#retire();
      }
    });
    this.feature.addEventListener("abort", this.#retire, { once: true });
    if (this.feature.aborted) {
      this.#retire();
    }
  }

  close(): void {
    this.#closed = true;
    this.#unsubscribe?.();
    this.feature.removeEventListener("abort", this.#retire);
    this.#dropSecrets();
  }

  enter(code: string): void {
    if (!this.#busy() && !this.#retired) {
      this.#code.set(code);
    }
  }

  leave(): void {
    if (this.#busy()) {
      return;
    }
    if (this.#plan()) {
      void this.services.cancel(this.target.client).catch(() => undefined);
    }
    this.finish(false);
  }

  check(): Promise<void> {
    return this.canCheck() ? this.#run(() => this.#check(this.#code())) : Promise.resolve();
  }

  move(): Promise<void> {
    const plan = this.#plan();
    return plan && !this.#busy() ? this.#run(() => this.#move(plan)) : Promise.resolve();
  }

  readonly #retire = (): void => {
    this.#retired = true;
    this.#dropSecrets();
    if (!this.#committing) {
      this.finish(false);
    }
  };

  #dropSecrets(): void {
    this.#code.set("");
    this.#plan.set(null);
  }

  async #run(work: () => Promise<void>): Promise<void> {
    this.#busy.set(true);
    this.#refused.set(null);
    this.#error.set(null);
    try {
      await work();
    } finally {
      this.#busy.set(false);
    }
  }

  async #check(kitText: string): Promise<void> {
    const { client, signedIn, hostname } = this.target;
    try {
      const result = await this.services.prepare({ client, signedIn, kitText });
      if (this.#retired || this.#closed) {
        return;
      }
      if (result.ok) {
        this.#code.set("");
        this.#plan.set(result.plan);
      } else {
        this.#refused.set(refusalMessage(result, hostname));
      }
    } catch (cause) {
      if (!this.#retired && !this.#closed) {
        this.#error.set(openClawIdUiError(cause, "setup"));
      }
    }
  }

  async #move(plan: RebindPlan): Promise<void> {
    if (this.#retired) {
      return;
    }
    let result: RebindCommitResult;
    this.#committing = true;
    try {
      result = await this.services.commit(this.target.client, plan);
    } catch (cause) {
      const error = openClawIdUiError(cause, "setup");
      if (this.#retired) {
        showToast({ severity: "error", message: error.message });
        this.finish(false);
      } else {
        this.#error.set(error);
      }
      return;
    } finally {
      this.#committing = false;
    }
    reportMoved(result);
    this.finish(true);
  }
}
