import { computed } from "@angular/core";
import { normalizeAgentModelRefForConfig } from "@openclaw-src/config/model-input.ts";
import type { AgentsListResult } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import {
  resolveAgentConfig,
  resolveModelFallbacks,
  resolveModelPrimary,
} from "@ui/lib/agents/display.ts";
import {
  createAgentModelOptions,
  createPrimaryModelExclusion,
} from "@ui/lib/agents/model-options.ts";
import { buildQualifiedChatModelValue } from "@ui/lib/chat/model-ref.ts";
import { thinkingLevelLabel } from "@ui/lib/chat/thinking-level-label.ts";
import { resolveModelRuntimeEntry } from "@ui/lib/model-runtime-choice.ts";
import { modelSettingPrimary } from "@ui/lib/model-setting.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { createAgentConfigActions } from "@ui/pages/agents/agent-config-actions.ts";
import {
  createModelSettingsRows,
  speedLabel,
  type FallbackSetting,
  type ModelSettingsInput,
} from "../../model-providers/state/model-settings-rows";
import type { AgentsPageView } from "./agents-page-state";

registerEnglishCatalog(registerSettingsEnglish);

const INHERIT_UTILITY = "__openclaw_inherit_utility__";
const INHERIT_SUBAGENT = "__openclaw_inherit_subagent__";

export type AgentModelSettingsInput = Pick<
  AgentsPageView["overview"],
  "modelCatalog" | "decisionModels" | "onModelCatalogOpen"
> &
  ReturnType<typeof createAgentConfigActions>["models"] & {
    agent: AgentsListResult["agents"][number];
    configForm: Record<string, unknown> | null;
    /** The form that model choices are written to. */
    modelConfigForm: Record<string, unknown> | null;
    canUpdate: boolean;
  };

function inheritLabel(value?: string | null): string {
  return value
    ? t("agents.overview.inheritDefaultModel", { model: value })
    : t("agents.overview.inheritDefault");
}

/** The models of one agent and what it takes from the defaults. Call it in an injection context. */
export function createAgentModelSettings(
  input: () => AgentModelSettingsInput,
  options: { revealed?: () => boolean } = {},
) {
  const config = computed(() => resolveAgentConfig(input().modelConfigForm, input().agent.id));
  const behavior = computed(() => resolveAgentConfig(input().configForm, input().agent.id));
  const disabled = computed(() => !input().canUpdate || !input().modelConfigForm);
  const ownPrimary = computed(() => resolveModelPrimary(config().entry?.model));
  const defaultPrimary = computed(() => resolveModelPrimary(config().defaults?.model));
  const primary = computed(
    () => ownPrimary() ?? defaultPrimary() ?? resolveModelPrimary(input().agent.model),
  );
  const catalogEntry = computed(() =>
    input().modelCatalog.find(
      (model) => buildQualifiedChatModelValue(model.id, model.provider) === primary(),
    ),
  );
  /** The list of agents can still describe the model from before an edit. */
  const rosterDescribesModel = computed(() => {
    const listed = input().agent.model?.primary;
    return !catalogEntry() || !listed || listed === primary();
  });
  const primaryEntry = computed(() =>
    resolveModelRuntimeEntry(
      catalogEntry(),
      rosterDescribesModel() ? input().agent.agentRuntime?.id : undefined,
    ),
  );
  const utility = computed(() => modelSettingPrimary(config().entry?.utilityModel ?? null));
  const defaultUtility = computed(() =>
    modelSettingPrimary(config().defaults?.utilityModel ?? null),
  );
  const subagent = computed(() => resolveModelPrimary(config().entry?.subagents?.model));
  const modelOptions = computed(() =>
    createAgentModelOptions(input().modelConfigForm, input().modelCatalog, input().agent.id),
  );

  function thinkingDefaultLabel(): string {
    const { agent, configForm } = input();
    if (!configForm) {
      return thinkingLevelLabel(t, agent.thinkingDefault ?? "");
    }
    if (!rosterDescribesModel()) {
      return inheritLabel();
    }
    const inherited =
      agent.thinkingInheritedDefault ??
      (behavior().entry?.thinkingDefault ? undefined : agent.thinkingDefault);
    return inheritLabel(inherited ? thinkingLevelLabel(t, inherited) : null);
  }

  function fallbacks(field: "model" | "utilityModel") {
    const chat = field === "model";
    const own = computed(() => resolveModelFallbacks(config().entry?.[field]));
    /** An own model does not take the fallbacks of the default model. */
    const strict = computed(() => (chat ? Boolean(ownPrimary()) : utility() !== undefined));
    const inherited = computed(() => {
      if (strict()) {
        return [];
      }
      const { agent, modelConfigForm } = input();
      return (
        resolveModelFallbacks(config().defaults?.[field]) ??
        (chat && !modelConfigForm ? agent.model?.fallbacks : undefined) ??
        []
      );
    });
    const chain = computed(() => own() ?? inherited());
    const isExcluded = computed(() =>
      createPrimaryModelExclusion(
        input().modelConfigForm,
        chat ? primary() : (utility() ?? defaultUtility() ?? null),
        input().agent.id,
      ),
    );
    const blocked = computed(() => disabled() || (!chat && (utility() ?? defaultUtility()) === ""));
    const write = (values: string[] | null) => {
      if (blocked()) {
        return;
      }
      const { agent, onModelFallbacksChange, onUtilityFallbacksChange } = input();
      (chat ? onModelFallbacksChange : onUtilityFallbacksChange)(agent.id, values);
    };
    return {
      setting: computed((): FallbackSetting => {
        const models = inherited().join(", ") || t("modelProviders.defaults.noFallback");
        const [first, ...rest] = chain();
        return {
          fallbacks: chain(),
          options: modelOptions()
            .withCurrent(own()?.[0])
            .filter((option) => !rest.includes(option.value) || option.value === first),
          isExcluded: isExcluded(),
          disabled: blocked(),
          inherit: {
            selected: own() === null,
            label: strict()
              ? t("agents.overview.automaticFallbacks", { models })
              : inheritLabel(models),
            reset: () => write(null),
          },
          onOpen: () => input().onModelCatalogOpen(),
          onChange: (value) => write(value === null ? [] : [value, ...rest]),
        };
      }),
      /** All fallbacks in order, for the list that edits the whole chain. */
      chain: computed(() => ({
        value: chain(),
        options: modelOptions().options,
        isExcluded: isExcluded(),
        disabled: blocked(),
        allowCustom: input().modelConfigForm !== null,
        keyOf: normalizeAgentModelRefForConfig,
        change: (values: string[]) => write(values),
      })),
    };
  }
  const chatFallbacks = fallbacks("model");
  const utilityFallbacks = fallbacks("utilityModel");

  const settings = computed((): ModelSettingsInput => {
    const props = input();
    const { agent, modelConfigForm } = props;
    const { entry, defaults } = config();
    const own = behavior().entry;
    const defaultSpeed = behavior().defaults?.fastModeDefault;
    const picker = { disabled: disabled(), onOpen: () => props.onModelCatalogOpen() };
    const behaviorDisabled = !props.canUpdate || !props.configForm;
    const change = (apply: () => void) => {
      if (!disabled()) {
        apply();
      }
    };
    return {
      model: primaryEntry(),
      thinkingLevels:
        (rosterDescribesModel() ? agent.thinkingLevels : undefined) ??
        primaryEntry()?.thinkingLevels,
      primary: {
        ...picker,
        id: "agent-primary-model",
        value: (modelConfigForm ? ownPrimary() : primary()) ?? "",
        options: [
          {
            value: "",
            label: modelConfigForm ? inheritLabel(defaultPrimary()) : t("agents.overview.notSet"),
          },
          ...modelOptions().withCurrent(primary()),
        ],
        title: primary() ?? undefined,
        onChange: (value) => change(() => props.onModelChange(agent.id, value || null)),
      },
      thinking: {
        value: own?.thinkingDefault,
        overridden: own?.thinkingDefault !== undefined,
        defaultLabel: thinkingDefaultLabel(),
        disabled: behaviorDisabled,
        onChange: (value) => props.onThinkingDefaultChange(agent.id, value),
        onReset: () => props.onThinkingDefaultChange(agent.id, null),
      },
      speed: {
        value: own?.fastModeDefault,
        overridden: own?.fastModeDefault !== undefined,
        defaultLabel: inheritLabel(defaultSpeed === undefined ? null : speedLabel(defaultSpeed)),
        disabled: behaviorDisabled,
        onChange: (value) => props.onFastModeDefaultChange(agent.id, value),
        onReset: () => props.onFastModeDefaultChange(agent.id, null),
      },
      hasAdvanced:
        resolveModelFallbacks(entry?.model) !== null ||
        entry?.subagents?.model !== undefined ||
        entry?.utilityModel !== undefined ||
        entry?.decisionModel !== undefined,
      fallback: chatFallbacks.setting(),
      utilityFallback: utilityFallbacks.setting(),
      subagent: {
        ...picker,
        id: "agent-subagent-model",
        value: subagent() ?? INHERIT_SUBAGENT,
        options: [
          {
            value: INHERIT_SUBAGENT,
            label: inheritLabel(resolveModelPrimary(defaults?.subagents?.model)),
          },
          ...modelOptions().withCurrent(subagent()),
        ],
        title: subagent() ?? undefined,
        onChange: (value) =>
          change(() =>
            props.onSubagentModelChange(agent.id, value === INHERIT_SUBAGENT ? null : value),
          ),
      },
      utility: {
        ...picker,
        id: "agent-utility-model",
        value: utility() ?? INHERIT_UTILITY,
        options: [
          {
            value: INHERIT_UTILITY,
            label: inheritLabel(
              (defaultUtility() ?? t("agents.overview.utilityModelInheritAutomatic")) ||
                t("modelProviders.defaults.disabled"),
            ),
          },
          { value: "", label: t("agents.overview.utilityModelDisabled") },
          ...modelOptions().withCurrent(utility()),
        ],
        title: utility() || undefined,
        onChange: (value) =>
          change(() =>
            props.onUtilityModelChange(agent.id, value === INHERIT_UTILITY ? null : value),
          ),
      },
      decision: {
        ...picker,
        id: "agent-decision-model",
        models: props.decisionModels,
        value: entry?.decisionModel,
        inherit: { model: defaults?.decisionModel },
        onChange: (value) => change(() => props.onDecisionModelChange(agent.id, value)),
      },
    };
  });

  return {
    /** For `<app-model-settings-rows>`, which builds its rows from them itself. */
    settings,
    rows: createModelSettingsRows(settings, options),
    fallbackChain: chatFallbacks.chain,
    utilityFallbackChain: utilityFallbacks.chain,
  };
}

export type AgentModelSettings = ReturnType<typeof createAgentModelSettings>;
