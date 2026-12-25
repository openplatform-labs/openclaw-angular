import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { formatModelRuntimeLabel } from "@ui/lib/model-runtime-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatModelPickerOption } from "@ui/pages/chat/components/chat-model-picker-options.ts";
import { modelRuntimeId } from "./model-groups";

registerEnglishCatalog(registerModelControlsEnglish);

export interface RuntimeChoice {
  /** Null is the runtime that the Gateway chooses. */
  readonly runtime: string | null;
  readonly label: string;
  /** For the list that explains the choices. Undefined for the default. */
  readonly detail: string | undefined;
  readonly tooltip: string;
  readonly selected: boolean;
  readonly blocked: boolean;
  /** The row of the current model for this runtime. */
  readonly option: ChatModelPickerOption | undefined;
}

/**
 * Where the models of a provider can run. Null while there is only one place.
 *
 * Port of ChatModelSettings in ui/src/pages/chat/components/chat-model-settings.tsx.
 */
export function resolveRuntimeChoices(
  options: readonly ChatModelPickerOption[],
  selectedModel: string,
  selectedRuntime: string | null,
): readonly RuntimeChoice[] | null {
  const first = options[0];
  if (!first || new Set(options.map(modelRuntimeId)).size < 2) {
    return null;
  }
  const model =
    options.find((option) => option.value === selectedModel || (option.isDefault && !selectedModel))
      ?.value ?? first.value;
  return [...new Set(options.map(modelRuntimeId)).add(selectedRuntime)].map((runtime) => {
    const presentation =
      runtime === null
        ? { label: t("chat.modelControls.default"), detail: undefined }
        : formatModelRuntimeLabel(first.provider, runtime, t);
    const label = presentation?.label ?? "";
    const option = options.find(
      (entry) =>
        (entry.value === model || (entry.isDefault && !model)) && modelRuntimeId(entry) === runtime,
    );
    // A missing sign-in does not block it: choosing it opens the setup.
    const blocked = option
      ? option.disabled === true &&
        option.unavailableReason !== "missing-auth" &&
        option.unavailableReason !== "auth-failed"
      : runtime !== selectedRuntime;
    return {
      runtime,
      label,
      detail:
        runtime === null
          ? undefined
          : (presentation?.detail ??
            t("chat.modelControls.completionRoutes.harness.detail", { runtime: label })),
      tooltip: blocked ? t("chat.modelControls.runtimeUnavailable") : (presentation?.detail ?? ""),
      selected: runtime === selectedRuntime,
      blocked,
      option,
    };
  });
}
