import {
  hasModelPickerOptions,
  isModelPickerOptionSelected,
  modelProviderId,
  type ChatModelPickerOption,
  type ChatModelPickerTargetGroup,
} from "@ui/pages/chat/components/chat-model-picker-options.ts";

export const FAVORITES_GROUP = "$favorites";

export type ModelGroup = {
  /** Shown at once. */
  lead: ChatModelPickerOption[];
  /** Behind "All models". */
  more: ChatModelPickerOption[];
};

export const modelOptionKey = (option: ChatModelPickerOption) =>
  JSON.stringify([option.value, option.agentRuntime ?? null]);

/** A favorite is also in the list of its provider, so its row there has another key. */
export const modelRowKey = (option: ChatModelPickerOption, provider: string) =>
  `${provider === FAVORITES_GROUP ? "favorite:" : ""}${modelOptionKey(option)}`;

/** Null is the runtime that the Gateway chooses. */
export const modelRuntimeId = (option: ChatModelPickerOption) =>
  option.agentRuntimeId ??
  (option.agentRuntime === null
    ? null
    : (option.agentRuntime ?? (option.provider === "claude-cli" ? "claude-cli" : "openclaw")));

/** One row for each model: the one of the chosen runtime, and always the default. */
export function providerRuntimeOptions(
  options: readonly ChatModelPickerOption[],
  selected: string | null,
): ChatModelPickerOption[] {
  return [...Map.groupBy(options, (option) => option.value).values()].flatMap((choices) => {
    const choice = choices.find((option) => modelRuntimeId(option) === selected) ?? choices[0];
    return choices.filter((option) => option === choice || option.isDefault);
  });
}

const known = (
  models: ReadonlyMap<string, ChatModelPickerOption>,
  keys: readonly string[] | undefined,
) =>
  (keys ?? []).flatMap((key) => {
    const option = models.get(key);
    return option ? [option] : [];
  });

/**
 * The models by provider: the default first, then the chosen one, the favorites and the
 * recommended ones. What was a favorite when the picker opened keeps its place while it is open.
 *
 * Port of prepareChatModelPickerPanel in ui/src/pages/chat/components/chat-model-picker-options.tsx.
 */
export function prepareModelGroups(
  params: {
    readonly modelOptions: readonly ChatModelPickerOption[];
    readonly selectedModelValue: string;
    readonly selectedAgentRuntime?: string;
    readonly targetGroups?: readonly ChatModelPickerTargetGroup[];
  },
  favorites?: {
    readonly keys: readonly string[];
    readonly savedKeys: readonly string[];
    readonly opening: {
      readonly keys: readonly string[];
      readonly selected: string;
      readonly favoritesTab?: boolean;
    };
  },
  modelOrder?: ReadonlyMap<string, readonly string[]>,
) {
  const { modelOptions } = params;
  const active = modelOptions.find((option) =>
    isModelPickerOptionSelected(option, params.selectedModelValue, params.selectedAgentRuntime),
  );
  const leading = active ?? modelOptions.find((option) => option.isDefault);
  const recommending = new Set(
    modelOptions.filter((option) => option.recommended).map(modelProviderId),
  );
  const groups = new Map<string, ModelGroup>();
  for (const option of modelOptions) {
    const provider = modelProviderId(option);
    const group = groups.get(provider) ?? { lead: [], more: [] };
    if (option.isDefault) {
      group.lead.unshift(option);
    } else if (option === leading) {
      group.lead.splice(group.lead[0]?.isDefault ? 1 : 0, 0, option);
    } else if (option.recommended || !recommending.has(provider)) {
      group.lead.push(option);
    } else {
      group.more.push(option);
    }
    groups.set(provider, group);
  }
  for (const [provider, group] of groups) {
    if (group.lead.length + group.more.length < 10) {
      group.lead.push(...group.more);
      group.more = [];
    } else if (!recommending.has(provider)) {
      group.more = group.lead.splice(9);
    }
  }
  const byModel = new Map(modelOptions.map((option) => [option.value, option]));
  const openingFavorites = known(byModel, favorites?.opening.keys);
  for (const [provider, group] of groups) {
    const promoted = new Set([
      ...[...group.lead, ...group.more].filter(
        (option) => option.isDefault || option.value === favorites?.opening.selected,
      ),
      ...openingFavorites.filter((option) => modelProviderId(option) === provider),
    ]);
    group.lead = [...promoted, ...group.lead.filter((option) => !promoted.has(option))];
    group.more = group.more.filter((option) => !promoted.has(option));
    const order = modelOrder?.get(provider);
    if (order?.length) {
      const positions = new Map(order.map((ref, index) => [ref, index]));
      const rank = (option: ChatModelPickerOption) => positions.get(option.value) ?? order.length;
      const leadLength = group.lead.length;
      const sorted = [...group.lead, ...group.more].toSorted(
        (left, right) =>
          Number(right.isDefault) - Number(left.isDefault) || rank(left) - rank(right),
      );
      group.lead = sorted.slice(0, leadLength);
      group.more = sorted.slice(leadLength);
    }
  }
  const providerGroups: (readonly [string, ModelGroup])[] = [...groups];
  const activeProvider = active && modelProviderId(active);
  const fallbackProvider = (leading && modelProviderId(leading)) ?? providerGroups[0]?.[0];
  let openingProvider = activeProvider;
  if (providerGroups.length > 1 && favorites?.savedKeys.some((key) => byModel.has(key))) {
    providerGroups.unshift([FAVORITES_GROUP, { lead: known(byModel, favorites.keys), more: [] }]);
    if (favorites.opening.favoritesTab) {
      openingProvider = FAVORITES_GROUP;
    }
  }
  return {
    providerGroups,
    activeProvider: activeProvider ?? fallbackProvider,
    /** The tab that is shown first. */
    openingProvider: openingProvider ?? fallbackProvider,
    targetGroups: params.targetGroups ?? [],
    hasOptions: hasModelPickerOptions(params),
    hasSelectableOptions: modelOptions.some((option) => !option.disabled),
  };
}

export type PreparedModelGroups = ReturnType<typeof prepareModelGroups>;
