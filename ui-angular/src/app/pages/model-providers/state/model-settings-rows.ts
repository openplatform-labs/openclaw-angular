import { computed, linkedSignal } from "@angular/core";
import { dedupeByKey } from "@openclaw-src/shared/dedupe-by-key.ts";
import { formatFastModeValue } from "@openclaw-src/shared/fast-mode.ts";
import type { FastMode, ModelCatalogEntry } from "@ui/api/types.ts";
import {
  decisionModelPickerParams,
  type DecisionModelPickerParams,
  type ModelPickerOption,
  type ModelPickerParams,
} from "@ui/components/model-picker-options.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { isChatFastModeProviderSupported } from "@ui/lib/chat/model-select-state.ts";
import { thinkingLevelLabel } from "@ui/lib/chat/thinking-level-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerModelControlsEnglish);

const INHERIT_FALLBACK = "__openclaw_inherit_fallback__";

type Behavior<Value> = {
  value?: Value;
  defaultLabel?: string;
  /** Whether the value is stored here and not only shown. */
  overridden: boolean;
  disabled: boolean;
  saving?: boolean;
  onChange: (value: Value) => void;
  onReset: () => void;
};

export type FallbackSetting = {
  fallbacks: string[];
  options: readonly (ModelPickerOption & { model?: string })[];
  isExcluded: (model: string) => boolean;
  disabled: boolean;
  title?: string;
  inherit?: { selected: boolean; label: string; reset: () => void };
  onOpen?: () => void;
  onChange: (model: string | null) => void;
};

type Picker = Omit<ModelPickerParams, "label">;

/** The model settings that the agent and the model providers pages have in common. */
export type ModelSettingsInput = {
  primary: Picker;
  thinking: Behavior<string>;
  thinkingLevels: ModelCatalogEntry["thinkingLevels"];
  speed: Behavior<FastMode>;
  model: ModelCatalogEntry | undefined;
  /** A setting in the folded part is stored, so the part starts open. */
  hasAdvanced: boolean;
  fallback: FallbackSetting;
  subagent: Picker;
  utility: Picker;
  utilityFallback: FallbackSetting;
  decision: DecisionModelPickerParams;
};

export function speedLabel(value: FastMode): string {
  if (value === "auto") {
    return t("quickSettings.model.fastModes.auto");
  }
  if (value === "ultrafast") {
    return t("chat.modelControls.ultrafast");
  }
  return t(value ? "chat.modelControls.fast" : "quickSettings.model.fastModes.off");
}

/** The speeds the model has. A stored speed stays visible when the model lost it. */
export function speedOptions(model: ModelCatalogEntry | undefined, saved: string | undefined) {
  const ready = model?.available === true;
  const fast =
    model?.supportsFastMode ?? (ready && isChatFastModeProviderSupported(model?.provider));
  const ultrafast = fast && ready && model?.serviceTiers?.includes("ultrafast") === true;
  return (["auto", true, "ultrafast", false] as const)
    .map((mode) => ({
      value: formatFastModeValue(mode),
      label: speedLabel(mode),
      disabled: mode === false ? false : mode === "ultrafast" ? !ultrafast : !fast,
    }))
    .filter((option) => !option.disabled || option.value === saved);
}

export function thinkingOptions(
  levels: ModelCatalogEntry["thinkingLevels"],
  saved: string | undefined,
) {
  const options = dedupeByKey(levels ?? [], (level) => level.id).map((level) => ({
    value: level.id,
    label: thinkingLevelLabel(t, level.id, level.label),
    disabled: false,
  }));
  if (saved && !options.some((option) => option.value === saved)) {
    options.push({ value: saved, label: thinkingLevelLabel(t, saved), disabled: true });
  }
  return options;
}

/** The first fallback as one choice. The rest of the chain is only counted. */
export function fallbackPicker(setting: FallbackSetting, label: string) {
  const { fallbacks, inherit } = setting;
  const options: ModelPickerOption[] = [
    ...(inherit ? [{ value: INHERIT_FALLBACK, label: inherit.label }] : []),
    {
      value: "",
      label:
        fallbacks.length > 1
          ? t("modelProviders.defaults.clearFallbacks", { count: String(fallbacks.length) })
          : t("modelProviders.defaults.noFallback"),
    },
    ...setting.options.filter((option) => !setting.isExcluded(option.model ?? option.value)),
  ];
  return {
    label,
    value: inherit?.selected ? INHERIT_FALLBACK : (fallbacks[0] ?? ""),
    options,
    disabled: setting.disabled,
    title: setting.title,
    onOpen: setting.onOpen,
    onChange: (value: string) => {
      if (inherit && value === INHERIT_FALLBACK) {
        inherit.reset();
      } else {
        setting.onChange(value || null);
      }
    },
    description:
      fallbacks.length > 1
        ? t(
            fallbacks.length === 2
              ? "modelProviders.defaults.moreFallbackOne"
              : "modelProviders.defaults.moreFallbacks",
            { count: String(fallbacks.length - 1) },
          )
        : undefined,
  };
}

function behaviorChoice<Value extends string>(
  behavior: Pick<
    Behavior<never>,
    "defaultLabel" | "overridden" | "disabled" | "saving" | "onReset"
  >,
  value: Value | undefined,
  options: { value: Value; label: string; disabled: boolean }[],
  change: (value: Value) => void,
) {
  return {
    value: value ?? ("" as const),
    options: [
      {
        value: "" as const,
        label: behavior.defaultLabel ?? t("quickSettings.model.default"),
        disabled: false,
      },
      ...options,
    ],
    disabled: behavior.disabled,
    saving: behavior.saving ?? false,
    /** Choosing the default again removes a stored value that equals it. */
    choose: (next: Value | "") => {
      if (behavior.disabled) {
        return;
      }
      if (next !== "") {
        if (next !== value && options.some((option) => option.value === next && !option.disabled)) {
          change(next);
        }
      } else if (value !== undefined || behavior.overridden) {
        behavior.onReset();
      }
    },
  };
}

/** Call it in an injection context. */
export function createModelSettingsRows(
  input: () => ModelSettingsInput,
  options: {
    /** The address points at a setting in the folded part. */
    revealed?: () => boolean;
  } = {},
) {
  const reveal = computed(() => options.revealed?.() || input().hasAdvanced);
  const moreOpen = linkedSignal<boolean, boolean>({
    source: reveal,
    computation: (revealed, previous) => revealed || previous?.value === true,
  });
  return {
    primary: computed((): ModelPickerParams => ({
      ...input().primary,
      label: t("modelProviders.defaults.primary"),
    })),
    thinking: computed(() => {
      const { thinking, thinkingLevels } = input();
      return behaviorChoice(
        thinking,
        thinking.value,
        thinkingOptions(thinkingLevels, thinking.value),
        thinking.onChange,
      );
    }),
    speed: computed(() => {
      const { speed, model } = input();
      const value = speed.value === undefined ? undefined : formatFastModeValue(speed.value);
      return behaviorChoice(speed, value, speedOptions(model, value), (next) =>
        speed.onChange(next === "auto" || next === "ultrafast" ? next : next === "on"),
      );
    }),
    moreOpen: moreOpen.asReadonly(),
    toggleMore: () => moreOpen.update((open) => !open),
    fallback: computed(() =>
      fallbackPicker(input().fallback, t("modelProviders.defaults.fallback")),
    ),
    subagent: computed((): ModelPickerParams => ({
      ...input().subagent,
      label: t("modelProviders.defaults.subagent"),
    })),
    utility: computed((): ModelPickerParams => ({
      ...input().utility,
      label: t("modelProviders.defaults.utility"),
    })),
    utilityFallback: computed(() =>
      fallbackPicker(input().utilityFallback, t("modelProviders.defaults.utilityFallback")),
    ),
    decision: computed(() => decisionModelPickerParams(input().decision, t)),
  };
}
