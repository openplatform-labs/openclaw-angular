import { computed, DestroyRef, inject, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { registerModelSetupEnglish } from "@ui/i18n/locales/en-model-setup.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  type ModelSetupWizardDraft,
  type ModelSetupWizardState,
  updateModelSetupWizardDraft,
} from "@ui/pages/model-setup/state.ts";
import {
  ModelSetupWizardRunner,
  type ModelSetupWizardCompletion,
  type WizardRunnerOptions,
} from "@ui/pages/model-setup/wizard-runner.ts";

registerModelSetupEnglish();
registerEnglishCatalog(registerSettingsEnglish);

/** Everything a sign-in wizard view shows, with its actions. */
export type WizardViewProps = {
  mode: "auth" | "prepare" | "activate";
  state: ModelSetupWizardState;
  busy?: boolean;
  admissionPending?: boolean;
  refreshWarning: string | null;
  doneMessage?: string;
  doneDescription?: string;
  doneAction?: { label: string; disabled?: boolean; onClick: () => void };
  /** Why the last cancel did not close the wizard. */
  cancellationNotice: string | null;
  value: unknown;
  onValueChange: (value: unknown) => void;
  onAnswer: (value: unknown, includeValue?: boolean) => void;
  onCancel: () => void;
  onClose: () => void;
  recovery?: { onRetry: () => void; onOpenSettings: () => void };
};

type Cancellation = { pending: true } | { pending: false; running: boolean; error?: unknown };

export function createWizardLogin(options: {
  deferBrowserTab?: boolean;
  getClient: () => GatewayBrowserClient | null;
  getAgentId: () => string | null;
  onClose: () => void;
  onCancelled?: () => void;
  onSessionMissing?: () => void;
  requestFailedMessage: () => string;
  sessionExpiredMessage: () => string;
  finishingMessage?: () => string;
  onAnswer?: (value: unknown, includeValue?: boolean) => void;
  onPresentationChange?: () => void;
  onBackgroundCompletion?: (completion: ModelSetupWizardCompletion) => Promise<void>;
  onStart?: WizardRunnerOptions["onStart"];
  recovery?: WizardViewProps["recovery"];
}) {
  const state = signal<ModelSetupWizardState>({ phase: "idle" });
  const draft = signal<ModelSetupWizardDraft>({ stepId: null, value: undefined });
  const attempt = signal<Cancellation | null>(null);
  let generation = 0;
  let cancellation: number | undefined;
  let disposed = false;

  const retireCancellation = () => {
    cancellation = undefined;
    attempt.set(null);
  };
  const runner = new ModelSetupWizardRunner({
    ...options,
    onChange: (next) => {
      if (disposed) {
        return;
      }
      if (next.phase === "starting") {
        generation += 1;
      }
      if (next.phase !== "step") {
        retireCancellation();
      }
      draft.update((current) => updateModelSetupWizardDraft(current, next));
      state.set(next);
      if (next.phase === "starting" || next.phase === "step") {
        options.onPresentationChange?.();
      }
    },
    cancelledMessage: () => t("modelSetup.wizard.cancelled"),
    gatewayNotRespondingMessage: () => t("modelSetup.wizard.dialogStartUnconfirmed"),
  });
  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    generation += 1;
    cancellation = undefined;
    runner.dispose();
  });

  const cancellationNotice = computed(() => {
    const current = attempt();
    if (!current || current.pending) {
      return null;
    }
    if (current.error !== undefined) {
      return t("modelSetup.wizard.cancelFailed", {
        error: formatUiError(current.error, options.requestFailedMessage()),
      });
    }
    return current.running
      ? (options.finishingMessage?.() ?? t("modelProviders.login.finishing"))
      : null;
  });

  function reset(): void {
    generation += 1;
    retireCancellation();
    void runner.cancel();
  }

  function viewProps(
    viewOptions: {
      mode?: "auth" | "prepare" | "activate";
      busy?: boolean;
      refreshWarning?: string | null;
      doneMessage?: string;
      doneDescription?: string;
      doneAction?: WizardViewProps["doneAction"];
    } = {},
  ): WizardViewProps {
    const current = state();
    return {
      mode: viewOptions.mode ?? "auth",
      state:
        current.phase === "step"
          ? { ...current, busy: current.busy || Boolean(viewOptions.busy) }
          : current,
      refreshWarning: viewOptions.refreshWarning ?? null,
      doneMessage: viewOptions.doneMessage,
      doneDescription: viewOptions.doneDescription,
      doneAction: viewOptions.doneAction,
      cancellationNotice: cancellationNotice(),
      value: draft().value,
      onValueChange: (value) => {
        draft.update((previous) => ({ ...previous, value }));
      },
      onAnswer:
        options.onAnswer ?? ((value, includeValue) => void runner.answer(value, includeValue)),
      onCancel: cancel,
      onClose: options.onClose,
      recovery: options.recovery,
    };
  }

  function cancel(): void {
    if (cancellation !== undefined || runner.state.phase === "done") {
      return;
    }
    const currentGeneration = generation;
    const shown: Cancellation = { pending: true };
    cancellation = currentGeneration;
    attempt.set(shown);
    const settle = (result: Cancellation) => {
      if (currentGeneration === generation) {
        cancellation = undefined;
      }
      if (attempt() === shown) {
        attempt.set(result);
      }
    };
    void runner
      .requestCancellation()
      .then((outcome) => {
        if (currentGeneration === generation && outcome === "cancelled") {
          options.onCancelled?.();
          options.onClose();
        }
        return outcome;
      })
      .then(
        (outcome) => settle({ pending: false, running: outcome === "running" }),
        (error: unknown) =>
          settle({
            pending: false,
            running: false,
            error: error ?? new Error(options.requestFailedMessage()),
          }),
      );
  }

  return {
    runner,
    state: () => {
      state();
      return runner.state;
    },
    /** A cancel request is waiting for the gateway. */
    get cancelling() {
      attempt();
      return cancellation !== undefined;
    },
    reset,
    viewProps,
  };
}

export type WizardLoginState = ReturnType<typeof createWizardLogin>;
