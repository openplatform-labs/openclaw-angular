import { computed, type Signal } from "@angular/core";
import { resolveChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import { getCronModelThinkingIncompatibility } from "@ui/lib/cron/model-thinking-validation.ts";
import { resolveModelCatalogState } from "@ui/lib/model-catalog-store.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  type NewSessionModelMetadata,
  reconcileDraftModelSelection,
  resolveDraftModelControls,
} from "@ui/pages/new-session/model-target.ts";
import type { ModelControlsOptions } from "../../../chat/model-controls";
import type { CronProps } from "../cron-props";

const SESSION_KEY = "cron-editor";
const NO_FAST_MODE = { active: false, currentOverride: "", label: "", supported: false } as const;

export type CronModelProps = Pick<
  CronProps,
  "form" | "connected" | "busy" | "canManage" | "onFormChange" | "models" | "editingJob"
>;

function modelMetadata(catalog: CronModelProps["models"]["catalog"]): NewSessionModelMetadata {
  if (!catalog?.hasSnapshot) return { catalog: [], hasSnapshot: false, status: "loading" };
  return {
    ...resolveModelCatalogState(catalog, { retired: catalog.retired }),
    // An automation stores a model, never the program that runs it.
    catalog: catalog.models.map(({ runtimeChoices: _runtimeChoices, ...entry }) => entry),
  };
}

/** The model and the reasoning level of the form, for createModelControls() of the message box. */
export function createCronModelOptions(
  props: Signal<CronModelProps>,
): Signal<ModelControlsOptions> {
  const metadata = computed(() => modelMetadata(props().models.catalog));
  return computed((): ModelControlsOptions => {
    const { busy, canManage, connected, form, models, onFormChange } = props();
    const model = form.payloadModel.trim();
    const facts = metadata();
    const {
      defaultTarget: _defaultTarget,
      contextWindowTarget: _contextWindowTarget,
      fastModeTarget: _fastModeTarget,
      ...draft
    } = resolveDraftModelControls({
      model,
      selection: { contextWindow: "", thinkingLevel: form.payloadThinking.trim() },
      metadata: facts,
      agent: models.agent,
    });
    const disabledReason = !canManage
      ? t("cron.adminRequired")
      : busy
        ? t("cron.form.saving")
        : undefined;
    return {
      ...draft,
      activeRunId: null,
      connected,
      gatewayAvailable: connected,
      loading: false,
      modelCatalog: facts.catalog,
      modelOverrides: { [SESSION_KEY]: model || null },
      modelSwitching: false,
      modelMutationDisabledReason: disabledReason,
      effortMutationDisabledReason: disabledReason,
      contextWindowTarget: {},
      fastModeDisplay: NO_FAST_MODE,
      sending: false,
      sessionKey: SESSION_KEY,
      selectedSession: undefined,
      sessionsResult: null,
      stream: null,
      onModelSelect: (next) => {
        if (next === model) return;
        const { thinkingLevel } = reconcileDraftModelSelection({
          model: next,
          thinkingLevel: form.payloadThinking.trim(),
          agent: models.agent,
          catalog: facts.catalog,
          modelSelectionPolicy: facts.modelSelectionPolicy,
        });
        onFormChange({ payloadModel: next, payloadThinking: thinkingLevel });
      },
      onThinkingSelect: (next) => {
        const { inherited } = resolveChatThinkingSelectState({
          catalog: facts.catalog,
          defaults: draft.thinkingDefaults,
          session: draft.thinkingSession,
          sessionKey: SESSION_KEY,
          sessionsResult: null,
        });
        onFormChange({ payloadThinking: next === inherited.value ? "" : next });
      },
    };
  });
}

/** The levels of the saved model, when the automation was saved with a level that it does not have. */
export function savedThinkingLevels(props: CronModelProps): readonly string[] | null {
  const payload = props.editingJob?.payload;
  if (payload?.kind !== "agentTurn") return null;
  const incompatibility = getCronModelThinkingIncompatibility(props.form, props.models.catalog, {
    model: payload.model,
    thinking: payload.thinking,
  });
  return incompatibility?.unchangedPersistedSelection ? incompatibility.supportedLevels : null;
}
