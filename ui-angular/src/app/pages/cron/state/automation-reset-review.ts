import { computed, inject, Injectable } from "@angular/core";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { automationRecovery, canRestoreAutomation } from "@ui/lib/cron/reset-recovery.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { storeSignal } from "../../../core/state/store-signal";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerSidebarAttentionEnglish);

/**
 * Automations paused by an OpenClaw ID reset. Provide it on the component that shows them: the
 * list is read and kept current while that component exists.
 */
@Injectable()
export class AutomationResetReview {
  readonly #dialogs = inject(DialogService);
  readonly #owner = automationRecovery(inject(GatewayService).store);
  readonly #state = storeSignal(this.#owner, () => this.#owner.state, { equal: Object.is });

  readonly jobs = computed(() => this.#state().jobs);
  readonly busy = computed(() => this.#state().busy);
  /** Which step failed: reading the list, or restoring. */
  readonly error = computed(() => this.#state().error ?? null);
  readonly result = computed(() => this.#state().result ?? null);
  readonly visible = computed(
    () => this.jobs().length > 0 || this.error() !== null || this.result() !== null,
  );
  /** For the list filter: true until the first read says otherwise. */
  readonly mayHavePaused = computed(
    () => !this.#state().loaded || this.jobs().length > 0 || this.error() !== null || this.busy(),
  );
  readonly hasEligible = computed(() => this.jobs().some(canRestoreAutomation));
  readonly canRestore = computed(
    () => this.hasEligible() && !this.busy() && this.error() !== "load",
  );
  readonly needsVerification = computed(
    () => this.error() !== "load" && this.jobs().some((job) => job.blocked === "unknown"),
  );
  readonly restoreLabel = computed(() =>
    t(
      this.jobs().some((job) => job.blocked)
        ? "openclawId.automationsRestoreEligible"
        : "openclawId.automationsRestore",
    ),
  );

  refresh(): Promise<void> {
    return this.#owner.refresh();
  }

  dismissResult(): void {
    this.#owner.dismissResult();
  }

  /** Asks for confirmation; a connection or account change cancels the question. */
  restore(): Promise<void> {
    const confirmLabel = this.restoreLabel();
    return this.#owner.restore((signal) =>
      this.#dialogs.confirm({
        title: t("openclawId.automationsConfirm"),
        message: t("openclawId.automationsExplain"),
        confirmLabel,
        signal,
      }),
    );
  }
}
