import { computed } from "@angular/core";
import { splitTrailingAuthProfile } from "@openclaw-src/agents/model-ref-profile.ts";
import { dedupeByKey } from "@openclaw-src/shared/dedupe-by-key.ts";
import type { ModelAuthStatusProvider } from "@ui/api/types.ts";
import type { ModelPickerOption } from "@ui/components/model-picker-options.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import {
  canonicalModelAuthProviderId,
  listEffectiveModelAuthProviders,
} from "@ui/lib/model-auth.ts";
import { describeModelProviderAuth } from "@ui/lib/model-provider-auth-label.ts";
import { resolveModelRuntimeEntry } from "@ui/lib/model-runtime-choice.ts";
import { formatCompletionRoute, formatModelRuntimeLabel } from "@ui/lib/model-runtime-label.ts";
import { modelSettingFallbacks, modelSettingPrimary } from "@ui/lib/model-setting.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type {
  ModelDefaultsSaveField,
  ModelRuntimePick,
} from "@ui/pages/model-providers/config-mutation.ts";
import {
  modelCatalogRef,
  type AgentUtilityOverride,
  type DefaultModelSelection,
  type ModelPickerEntry,
} from "@ui/pages/model-providers/data.ts";
import { createSettledRead } from "../../agents/state/settled-read";
import type { ModelProvidersPageState } from "./model-providers-page-state";
import type { ModelSettingsInput } from "./model-settings-rows";
import { isProviderUsable } from "./status-presentation";

registerEnglishCatalog(registerSettingsEnglish);

const AUTOMATIC_UTILITY = "__openclaw_automatic_utility__";
const INHERIT_SUBAGENT = "__openclaw_inherit_subagent__";

export type ModelProvidersView = ReturnType<ModelProvidersPageState["view"]>;

export type DefaultModelsInput = Pick<
  ModelProvidersView,
  | "authStatus"
  | "automaticUtilityModel"
  | "busy"
  | "cards"
  | "catalogDiscoveryError"
  | "catalogReceipt"
  | "configBusy"
  | "configuredModels"
  | "decisionModels"
  | "defaultsMutationBlockedReason"
  | "defaultsSaving"
  | "defaultsSavingField"
  | "fastMode"
  | "fastModeOverridden"
  | "messages"
  | "onCatalogRetry"
  | "onDecisionChange"
  | "onFallbackChange"
  | "onFastModeChange"
  | "onFastModeReset"
  | "onPrimaryChange"
  | "onSubagentChange"
  | "onThinkingChange"
  | "onThinkingReset"
  | "onUtilityChange"
  | "onUtilityFallbackChange"
  | "thinkingLevel"
  | "thinkingOverridden"
  | "utilityOverrides"
  | "utilityRuntime"
> & { defaultModels: DefaultModelSelection };

type AuthProviders = ReadonlyMap<string, ModelAuthStatusProvider>;
type ChatChoice = ModelPickerOption & { model: string; runtime?: ModelRuntimePick };

function modelOption(model: ModelPickerEntry, authProviders: AuthProviders): ModelPickerOption {
  const ref = modelCatalogRef(model);
  const provider = authProviders.get(canonicalModelAuthProviderId(model.provider));
  const auth = provider
    ? describeModelProviderAuth(provider, {
        authProfileId: splitTrailingAuthProfile(ref).profile,
        projection: "available-credentials",
      })
    : undefined;
  return {
    value: ref,
    label: model.name || ref,
    ...(auth ? { description: [auth.label, auth.detail].filter(Boolean).join(" · ") } : {}),
    ...(model.available === false ? { disabled: true } : {}),
    ...(model.provider ? { provider: model.provider } : {}),
  };
}

/** One choice for each model, or one for each runtime of a model that has several. */
function chatChoices(
  models: readonly ModelPickerEntry[],
  authProviders: AuthProviders,
  runtimePins: DefaultModelSelection["runtimes"],
): Map<string, ChatChoice> {
  const choices = new Map<string, ChatChoice>();
  for (const entry of models) {
    const row = modelOption(entry, authProviders);
    const model = row.value;
    const pin = runtimePins?.[model]?.id;
    const runtimes = entry.defaultModelRuntimes;
    const alternatives =
      runtimes?.alternatives.filter((choice) => choice.manualSelectionAllowed !== false) ?? [];
    const base = runtimes?.base.agentRuntime.id ?? entry.agentRuntime?.id;
    const baseDisabled =
      (runtimes ? runtimes.base.available === false : row.disabled === true) ||
      entry.manualSelectionAllowed === false;
    if (entry.selectionRef || !base || (alternatives.length === 0 && (!pin || pin === base))) {
      const label =
        pin && !entry.selectionRef
          ? formatModelRuntimeLabel(entry.provider, pin)?.label
          : undefined;
      choices.set(model, {
        ...row,
        ...(label ? { label: `${row.label} · ${label}`, labelSuffix: ` · ${label}` } : {}),
        model,
        disabled: baseDisabled,
      });
      continue;
    }
    const selected = pin ?? base;
    const add = (id: string, disabled: boolean) => {
      const value = id === selected ? model : JSON.stringify([model, id]);
      const label = formatModelRuntimeLabel(entry.provider, id)?.label ?? id;
      choices.set(value, {
        ...row,
        value,
        model,
        label: `${row.label} · ${label}`,
        labelSuffix: ` · ${label}`,
        disabled,
        runtime: { id, base },
      });
    };
    add(base, baseDisabled);
    for (const choice of alternatives) {
      add(choice.agentRuntime.id, choice.available === false);
    }
    if (!choices.has(model)) {
      add(selected, true);
    }
  }
  return choices;
}

/** What each agent with its own utility model uses instead of the default. */
export function utilityOverrideRows(
  overrides: readonly AgentUtilityOverride[],
  models: readonly ModelPickerEntry[],
): { agentId: string; label: string; text: string }[] {
  const labels = new Map<string, string>();
  const named = Map.groupBy(
    models.filter((model) => model.selectionRef === undefined),
    (model) => model.name.trim().toLowerCase(),
  );
  for (const group of named.values()) {
    for (const model of group) {
      const ref = modelCatalogRef(model);
      const name = model.name.trim();
      if (name && name !== ref) {
        labels.set(ref, group.length > 1 ? `${name} (${ref})` : name);
      }
    }
  }
  const labelOf = (ref: string) => labels.get(ref) ?? ref;
  return overrides.map(({ agentId, label, model, fallbacks }) => ({
    agentId,
    label,
    text: [
      model === undefined
        ? t("modelProviders.defaults.utilityOverrideDefaultModel")
        : labelOf(model) || t("modelProviders.defaults.disabled"),
      ...(fallbacks.length > 0
        ? [
            t("modelProviders.defaults.utilityOverrideFallbacks", {
              models: fallbacks.map(labelOf).join(", "),
            }),
          ]
        : []),
    ].join(" · "),
  }));
}

/** The failure of the discovery the page waits for. A running discovery hides the last one. */
function createCatalogError(input: () => DefaultModelsInput) {
  const discovery = createSettledRead(() => input().catalogReceipt?.promise);
  return computed(() => {
    const { cards, catalogDiscoveryError, defaultModels } = input();
    const { pending, value } = discovery();
    const known =
      defaultModels.primary || cards.some(isProviderUsable) ? catalogDiscoveryError : null;
    const failure = pending ? null : (value ?? known);
    return failure ? formatUiError(new Error(failure)) : null;
  });
}

/** The default models of the installation. Call it in an injection context. */
export function createDefaultModels(input: () => DefaultModelsInput) {
  const canMutate = computed(
    () => input().defaultsMutationBlockedReason === null && !input().configBusy,
  );
  const saving = computed(() => input().defaultsSaving || Boolean(input().busy["defaults"]));
  const configuredModels = computed(() => input().configuredModels);
  const authStatus = computed(() => input().authStatus);
  const authProviders = computed(
    () =>
      new Map(
        listEffectiveModelAuthProviders(authStatus()?.providers ?? []).map((provider) => [
          provider.provider,
          provider,
        ]),
      ),
  );
  const distinctModels = computed(() => dedupeByKey(configuredModels(), modelCatalogRef));
  const modelOptions = computed(() =>
    distinctModels().map((model) => modelOption(model, authProviders())),
  );
  const runtimePins = computed(() => input().defaultModels.runtimes);
  const choices = computed(() => chatChoices(distinctModels(), authProviders(), runtimePins()));
  const selectChat = (
    value: string,
    change: (model: string, runtime?: ModelRuntimePick) => void,
  ) => {
    const choice = choices().get(value);
    if (!choice || choice.disabled) {
      return;
    }
    if (choice.runtime) {
      change(choice.model, choice.runtime);
    } else {
      change(choice.model);
    }
  };
  const primaryModel = computed(() => {
    const { primary, runtimes } = input().defaultModels;
    return resolveModelRuntimeEntry(
      configuredModels().find((model) => modelCatalogRef(model) === primary),
      runtimes?.[primary]?.id,
    );
  });
  const utilityRoute = computed(() => formatCompletionRoute(input().utilityRuntime));

  function utilityOptions(selected: string): ModelPickerOption[] {
    const ref = input().automaticUtilityModel;
    const base = ref ? splitTrailingAuthProfile(ref).model : "";
    const entry = configuredModels().find((model) => modelCatalogRef(model) === base);
    const automatic = ref
      ? modelOption(
          {
            ...(entry ?? { id: base, name: base, provider: base.split("/", 1)[0] ?? "" }),
            selectionRef: ref,
          },
          authProviders(),
        )
      : undefined;
    const route = utilityRoute()?.label;
    const withRoute = (value: string, description: string | undefined) =>
      value === selected && route ? [description, route].filter(Boolean).join(" · ") : description;
    const auto = t("quickSettings.model.fastModes.auto");
    return [
      {
        value: AUTOMATIC_UTILITY,
        label: ref ? `${auto} · ${automatic?.label ?? ref}` : auto,
        provider: automatic?.provider,
        description:
          ref === null
            ? t("modelProviders.defaults.automaticUnavailable")
            : withRoute(AUTOMATIC_UTILITY, automatic?.description),
      },
      { value: "", label: t("modelProviders.defaults.disabled") },
      ...modelOptions().map((option) => {
        const description = withRoute(option.value, option.description);
        return description === option.description ? option : { ...option, description };
      }),
    ];
  }

  function behavior(field: Extract<ModelDefaultsSaveField, "thinking" | "fastMode">) {
    const own = input().defaultsSavingField === field;
    return { disabled: !canMutate() || (saving() && !own), saving: saving() && own };
  }

  const settings = computed((): ModelSettingsInput => {
    const props = input();
    const { primary, fallbacks, utilityModel, decisionModel, subagentModel } = props.defaultModels;
    const title = props.defaultsMutationBlockedReason ?? "";
    const locked = !canMutate() || saving();
    const modelsLocked = locked || configuredModels().length === 0;
    const chat = [...choices().values()];
    const utility = modelSettingPrimary(utilityModel) ?? AUTOMATIC_UTILITY;
    const subagent = modelSettingPrimary(subagentModel ?? null) || INHERIT_SUBAGENT;
    return {
      model: primaryModel(),
      thinkingLevels: primaryModel()?.thinkingLevels,
      primary: {
        value: primary,
        options: [
          ...(primary
            ? []
            : [
                {
                  value: "",
                  label: t("modelProviders.defaults.selectModel"),
                  disabled: true,
                },
              ]),
          ...(canMutate() ? chat : chat.map((option) => ({ ...option, disabled: true }))),
        ],
        disabled: configuredModels().length === 0 || saving(),
        title,
        onChange: (value) => {
          if (canMutate()) {
            selectChat(value, props.onPrimaryChange);
          }
        },
      },
      thinking: {
        ...behavior("thinking"),
        value: props.thinkingLevel,
        overridden: props.thinkingOverridden,
        onChange: props.onThinkingChange,
        onReset: props.onThinkingReset,
      },
      speed: {
        ...behavior("fastMode"),
        value: props.fastMode,
        overridden: props.fastModeOverridden,
        onChange: props.onFastModeChange,
        onReset: props.onFastModeReset,
      },
      hasAdvanced:
        fallbacks.length > 0 ||
        utilityModel !== null ||
        Boolean(decisionModel) ||
        subagent !== INHERIT_SUBAGENT,
      fallback: {
        fallbacks,
        isExcluded: (model) => model === primary,
        options: chat,
        disabled: modelsLocked || !primary,
        title,
        onChange: (value) => {
          if (value) {
            selectChat(value, props.onFallbackChange);
          } else {
            props.onFallbackChange(null);
          }
        },
      },
      subagent: {
        id: "model-providers-subagent-model",
        value: subagent,
        options: [
          { value: INHERIT_SUBAGENT, label: t("modelProviders.defaults.subagentInherit") },
          ...modelOptions(),
        ],
        disabled: modelsLocked,
        title,
        onChange: (value) => props.onSubagentChange(value === INHERIT_SUBAGENT ? null : value),
      },
      utility: {
        id: "model-providers-utility-model",
        value: utility,
        options: utilityOptions(utility),
        disabled: modelsLocked,
        title: title || utilityRoute()?.detail || "",
        onChange: (value) => props.onUtilityChange(value === AUTOMATIC_UTILITY ? null : value),
      },
      utilityFallback: {
        fallbacks: modelSettingFallbacks(utilityModel),
        isExcluded: (model) => model === modelSettingPrimary(utilityModel),
        options: modelOptions(),
        disabled: modelsLocked || utility === "",
        title,
        onChange: props.onUtilityFallbackChange,
      },
      decision: {
        id: "model-providers-decision-model",
        models: props.decisionModels,
        value: decisionModel,
        disabled: locked,
        title,
        onChange: props.onDecisionChange,
      },
    };
  });

  return {
    /** For `<app-model-settings-rows scope="model-providers">`. */
    settings,
    /** Agents that do not use the utility model chosen here. */
    utilityOverrides: computed(() =>
      utilityOverrideRows(input().utilityOverrides ?? [], distinctModels()),
    ),
    catalogError: createCatalogError(input),
    retryCatalog: () => input().onCatalogRetry(),
    message: computed(() => (canMutate() ? input().messages["defaults"] : undefined)),
  };
}

export type DefaultModels = ReturnType<typeof createDefaultModels>;
