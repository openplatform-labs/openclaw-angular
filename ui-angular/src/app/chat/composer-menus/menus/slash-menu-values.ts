import {
  prepareChatModelSelectCatalog,
  resolveChatModelSelectValues,
} from "@ui/lib/chat/model-select-state.ts";
import { resolveChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import {
  prepareChatModelCatalog,
  resolveChatModelPickerLabel,
} from "@ui/pages/chat/components/chat-model-catalog-presentation.ts";
import type { ChatModelControlsProps } from "@ui/pages/chat/components/chat-model-controls.types.ts";
import { formatEffortLabel } from "../../model-controls/context/effort-label";

export type SlashMenuCurrentValue = { readonly value: string; readonly label: string };
/** By the key of the command. */
export type SlashMenuCurrentValues = Readonly<Partial<Record<string, SlashMenuCurrentValue>>>;

/** What resolveSlashMenuValues reads of the model control of the session. */
export type SlashMenuModel = Pick<
  ChatModelControlsProps,
  | "agentDefaultModel"
  | "modelCatalog"
  | "modelCatalogState"
  | "modelOverrides"
  | "modelSelectionLocked"
  | "selectedAgentRuntime"
  | "selectedSession"
  | "sessionKey"
  | "sessionsResult"
  | "thinkingDefaults"
  | "thinkingSession"
>;

/**
 * The effort and the model in use, for the rows of /think and /model. Port of
 * ui/src/pages/chat/components/chat-composer-slash-menu-values.ts. The model control of a session
 * whose settings are read again already has the values that were saved.
 */
export function resolveSlashMenuValues(model: SlashMenuModel | undefined): SlashMenuCurrentValues {
  if (!model) {
    return {};
  }
  const { modelCatalog: catalog, modelCatalogState: state, sessionKey, sessionsResult } = model;
  const entries = prepareChatModelCatalog(catalog);
  const thinking = resolveChatThinkingSelectState({
    catalog,
    session: model.thinkingSession,
    defaults: model.thinkingDefaults,
    sessionKey,
    sessionsResult,
  }).selection;
  const selection = resolveChatModelSelectValues(
    {
      activeSession: model.selectedSession,
      agentDefaultModel: model.agentDefaultModel,
      chatModelCatalog: catalog,
      modelOverrides: model.modelOverrides ?? {},
      sessionKey,
      sessionsResult,
      modelSelectionPolicy: state.modelSelectionPolicy,
      catalogRetired: state.retired,
      catalogInitialized: state.initialized,
    },
    prepareChatModelSelectCatalog(catalog).options,
  );
  const listed =
    !(state.retired || state.initialized === false || state.modelSelectionPolicy?.restricted) ||
    (!state.retired && entries.entry(selection.currentOverride));
  const current = listed ? selection.currentOverride : "";
  const value = current || selection.defaultModel;
  const entry = entries.entry(value);
  return {
    ...(thinking.value
      ? { think: { value: thinking.value, label: formatEffortLabel(thinking.displayLabel) } }
      : {}),
    ...(value && !(model.modelSelectionLocked && !current)
      ? {
          model: {
            value,
            label: resolveChatModelPickerLabel(
              entry,
              entry?.name || value,
              model.selectedAgentRuntime ??
                model.selectedSession?.agentRuntime?.id ??
                entry?.agentRuntime?.id ??
                sessionsResult?.defaults.agentRuntime?.id,
            ),
          },
        }
      : {}),
  };
}
