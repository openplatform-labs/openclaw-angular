import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { sameRouteLocation } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { registerSettingsSidebarEnglish } from "@ui/i18n/locales/en-settings-sidebar.ts";
import {
  currentConfigConnectionEpoch,
  isConfigSaveFailureStatus,
  type ConfigAutoSaveStatus,
  type ConfigSaveFailureStatus,
} from "@ui/lib/config/config-state-model.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";

registerEnglishCatalog(registerSettingsSidebarEnglish);

export type SaveIndicatorCommand = "retry" | "save" | "reload" | "refresh" | "apply";

export type SaveIndicatorInput = {
  readonly status: ConfigAutoSaveStatus | "recovery";
  readonly lastError: string | null;
  /** The saved configuration waits for a restart of the gateway. */
  readonly needsApply: boolean;
  /** Edits wait for the next automatic save. */
  readonly pending: boolean;
  readonly savedNotice: boolean;
  readonly saving: boolean;
  readonly applying: boolean;
  readonly applyDisabled: boolean;
  /** Resolves when commands started now must no longer report here. */
  readonly presentationRetired: () => Promise<void>;
  /** The edits belong to another gateway than the connected one. */
  readonly retryBlockedByGateway: boolean;
  readonly run: Readonly<Record<SaveIndicatorCommand, () => Promise<unknown>>>;
};

/** Save state of the gateway configuration, for the settings sidebar and the embedded header. */
export function createSaveIndicatorInput(
  context: Pick<
    ApplicationContext,
    "router" | "runtimeConfig" | "overlays" | "lifecycleAbortSignal"
  >,
): Signal<SaveIndicatorInput> {
  let lifetime = Promise.withResolvers<void>();
  const retire = () => {
    lifetime.resolve();
    lifetime = Promise.withResolvers<void>();
  };
  const { router, runtimeConfig, lifecycleAbortSignal } = context;
  let { location } = router.getState();
  let epoch = currentConfigConnectionEpoch(runtimeConfig.state);
  const stopRoute = router.subscribe(() => {
    const next = router.getState().location;
    if (!sameRouteLocation(next, location)) {
      location = next;
      retire();
    }
  });
  const stopConfig = runtimeConfig.subscribe(() => {
    const next = currentConfigConnectionEpoch(runtimeConfig.state);
    if (next !== epoch) {
      epoch = next;
      retire();
    }
  });
  lifecycleAbortSignal?.addEventListener("abort", retire);
  inject(DestroyRef).onDestroy(() => {
    lifetime.resolve();
    stopRoute();
    stopConfig();
    lifecycleAbortSignal?.removeEventListener("abort", retire);
  });

  const config = projectOwner(runtimeConfig, (owner) => owner);
  const overlays = projectOwner(context.overlays, (owner) => owner.snapshot);
  return computed(() => {
    const { state, canApply, retryBlockedByGateway } = config.read();
    const update = overlays.read();
    return {
      status: state.configRecoveryError
        ? "recovery"
        : !state.connected && state.configAutoSaveStatus === "paused"
          ? "idle"
          : state.configAutoSaveStatus,
      lastError: state.configRecoveryError ?? state.lastError,
      needsApply: state.connected && state.configNeedsApply && !state.configApplyPromptHeld,
      pending: state.connected && state.configAutoSaveScheduled,
      savedNotice: state.configSavedNotice,
      saving: state.configSaving,
      applying: state.configApplying,
      applyDisabled:
        canApply === false ||
        state.configLoading ||
        state.configSaving ||
        (state.configFormDirty && state.configFormMode === "raw") ||
        update.updateRunning ||
        update.updateReconciliationPending,
      presentationRetired: () => lifetime.promise,
      retryBlockedByGateway,
      run: {
        retry: () => runtimeConfig.retry(),
        save: () => runtimeConfig.save(),
        reload: () => runtimeConfig.discardDraft(),
        refresh: () => runtimeConfig.refresh(),
        apply: () => runtimeConfig.apply(),
      },
    };
  });
}

export type SaveIndicatorAction = {
  readonly label: string;
  readonly disabled: boolean;
  readonly run: () => void;
};

export type SaveIndicatorView = {
  readonly kind:
    | "saving"
    | "saved"
    | "applying"
    | "paused"
    | "conflict"
    | "unconfirmed"
    | "apply"
    /** A card with a title, the reason and what to do about it. */
    | "failure";
  /** Title of the card, or the text of the line. */
  readonly text: string | null;
  readonly reason: string | null;
  readonly busy: boolean;
  /** The card of the failure stays while its retry runs. */
  readonly retrying: boolean;
  /** The first one of a failure card is the primary action when it is `retry`. */
  readonly actions: readonly (SaveIndicatorAction & { readonly name: string })[];
};

type Failure = { readonly kind: ConfigSaveFailureStatus; readonly reason: string | null };

const FAILURE_TITLE: Record<ConfigSaveFailureStatus, string> = {
  rejected: "configView.autoSaveRejected",
  deferred: "configView.autoSaveDeferred",
  error: "configView.autoSaveFailed",
  recovery: "configView.autoSaveFailed",
};

/** Port of ui/src/components/settings-save-indicator.tsx without its markup. */
export function createSaveIndicator(input: Signal<SaveIndicatorInput>) {
  const dialogs = inject(DialogService);
  type Run = { command: SaveIndicatorCommand; retried: Failure | null };
  const running = signal<Run | null>(null);
  const commandError = signal<string | null>(null);

  const state = computed(() => {
    const props = input();
    const command = running()?.command;
    if (command === "apply" || props.applying) {
      return "applying";
    }
    if (command === "retry" || command === "save" || props.saving || props.status === "saving") {
      return "saving";
    }
    if (props.status !== "idle" && props.status !== "saved") {
      return props.status;
    }
    if (props.pending) {
      return "saving";
    }
    return props.savedNotice ? "saved" : props.needsApply ? "apply" : null;
  });
  const failure = computed((): Failure | null => {
    const retried = running()?.retried;
    if (retried) {
      return retried;
    }
    const kind = state() ?? undefined;
    return isConfigSaveFailureStatus(kind)
      ? { kind, reason: input().lastError?.trim() || null }
      : null;
  });

  async function submit(command: SaveIndicatorCommand): Promise<void> {
    const props = untracked(input);
    if (untracked(running) || (command === "apply" && props.applyDisabled)) {
      return;
    }
    const run: Run = { command, retried: command === "retry" ? untracked(failure) : null };
    running.set(run);
    commandError.set(null);
    try {
      await Promise.race([props.run[command](), props.presentationRetired()]);
    } catch (error) {
      commandError.set(formatUiError(error));
    } finally {
      running.set(null);
    }
  }

  async function discard(): Promise<void> {
    if (untracked(running)) {
      return;
    }
    const confirmed = await dialogs.confirm({
      title: t("configView.discardChangesTitle"),
      message: t("configView.discardChangesMessage"),
      confirmLabel: t("configView.discardChanges"),
      danger: true,
    });
    if (confirmed) {
      await submit("reload");
    }
  }

  const view = computed((): SaveIndicatorView | null => {
    const kind = state();
    const failed = failure();
    if (!kind && !failed) {
      return null;
    }
    const props = input();
    const busy = running() !== null;
    const action = (name: SaveIndicatorCommand, label: string, disabled = busy) => ({
      name,
      label: t(label),
      disabled,
      run: () => void submit(name),
    });
    const discardAction = (label: string) => ({
      name: "discard",
      label: t(label),
      disabled: busy,
      run: () => void discard(),
    });
    if (failed) {
      const retrying = running()?.retried != null;
      const canRetry =
        failed.kind !== "recovery" && (failed.kind !== "error" || !props.retryBlockedByGateway);
      return {
        kind: "failure",
        text: t(retrying ? "configView.autoSaveSaving" : FAILURE_TITLE[failed.kind]),
        reason:
          failed.kind === "error" && failed.reason
            ? formatUiError(new UserFacingError(failed.reason)).replace(
                /^GatewayRequestError: /u,
                "",
              )
            : failed.reason,
        busy,
        retrying,
        actions: [
          ...(canRetry ? [action("retry", "configView.retry")] : []),
          ...(failed.kind !== "deferred" || props.pending
            ? [discardAction("configView.discardChanges")]
            : []),
        ],
      };
    }
    const line = (
      shown: Exclude<SaveIndicatorView["kind"], "failure">,
      text: string | null,
      actions: SaveIndicatorView["actions"] = [],
    ): SaveIndicatorView => ({
      kind: shown,
      text: text && t(text),
      reason: null,
      busy,
      retrying: false,
      actions,
    });
    switch (kind) {
      case "saving":
        return line(kind, "configView.autoSaveSaving");
      case "saved":
        return line(kind, "configView.autoSaveSaved");
      case "applying":
        return line(kind, "configView.applying");
      case "paused":
        return line(kind, "configView.autoSavePaused", [action("save", "configView.saveNow")]);
      case "conflict":
        return line(kind, "configView.autoSaveConflict", [discardAction("common.reload")]);
      case "unconfirmed":
        return line(kind, null, [
          action("refresh", "common.reload"),
          discardAction("configView.discardChanges"),
        ]);
      case "apply":
        return line(kind, null, [
          action("apply", "configView.applyChanges", busy || props.applyDisabled),
        ]);
      default:
        return null;
    }
  });

  return {
    /** Null when there is nothing to say. */
    view,
    /** A command that ended with an error, until the next one. Show it as an alert. */
    commandError: commandError.asReadonly(),
  };
}

export type SaveIndicator = ReturnType<typeof createSaveIndicator>;
