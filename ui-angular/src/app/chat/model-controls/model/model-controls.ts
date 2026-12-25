import { computed, type Signal } from "@angular/core";
import { resolveModelRuntimeRoute } from "@openclaw-src/shared/model-runtime-route.js";
import { modelMakerIconHint } from "@ui/components/provider-icon-data.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { resolveDaybreakAccessProgram } from "@ui/lib/chat/daybreak-access-program.ts";
import { resolvePreferredServerChatModelValue } from "@ui/lib/chat/model-ref.ts";
import {
  hasNoConnectedChatModel,
  prepareChatModelSelectCatalog,
  resolveChatFastModeSelectState,
  resolveChatModelSelectState,
  resolveChatModelTarget,
} from "@ui/lib/chat/model-select-state.ts";
import { resolveChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import type { ChatModelCatalogState } from "@ui/lib/model-catalog-store.ts";
import { isSessionRuntimePinned, resolveModelRuntimeEntry } from "@ui/lib/model-runtime-choice.ts";
import { i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  prepareChatModelCatalog,
  resolveChatModelPickerLabel,
} from "@ui/pages/chat/components/chat-model-catalog-presentation.ts";
import type { ChatModelControlsProps } from "@ui/pages/chat/components/chat-model-controls.types.ts";
import {
  isModelPickerOptionSelected,
  type ChatModelPickerOption,
} from "@ui/pages/chat/components/chat-model-picker-options.ts";
import type { EffortPickerOptions } from "../context/effort-picker";
import type { ModelPickerOptions } from "./model-picker-types";

registerEnglishCatalog(registerModelControlsEnglish);

const sameValues = (before: readonly unknown[], after: readonly unknown[]) =>
  before.every((value, index) => value === after[index]);

const formatPickerModelLabel = (label: string) => /^Default \((.+)\)$/u.exec(label)?.[1] ?? label;

const SELECTION_SCOPE_LABELS = new Map([
  ["session", "chat.modelControls.selectionScopeSession"],
  ["agent", "chat.modelControls.selectionScopeAgent"],
  ["global", "chat.modelControls.selectionScopeGlobal"],
]);

function resolveCatalogTriggerStatus(state: ChatModelCatalogState, optionCount: number) {
  if (state.status === "offline") {
    return undefined;
  }
  if (state.status === "error") {
    return optionCount === 0 ? t("chat.modelControls.modelsUnavailable") : undefined;
  }
  return state.hasSnapshot && optionCount === 0
    ? t("chat.modelControls.noModelsAvailable")
    : undefined;
}

export type ModelControlsOptions = ChatModelControlsProps & {
  /** The default of the agent is not known yet. */
  readonly initialDefaultsPending?: boolean;
};

export interface ModelControls {
  readonly model: ModelPickerOptions;
  readonly effort: EffortPickerOptions;
  /** False while there is no model that could think. */
  readonly showEffort: boolean;
}

/** Everything that decides which models can be chosen, so that other changes do not repeat it. */
function readSelectionInputs(props: ModelControlsOptions) {
  const state = props.modelCatalogState;
  const session = props.selectedSession;
  const defaults = props.sessionsResult?.defaults;
  const overrides = props.modelOverrides;
  return [
    props.modelCatalog,
    state.modelSelectionPolicy,
    state.retired === true,
    state.initialized,
    props.modelSelectionTarget,
    props.agentDefaultModel,
    overrides,
    props.sessionKey,
    props.modelSwitching,
    props.selectedAgentRuntime,
    props.modelSelectionLocked,
    props.sessionRowCurrent,
    session?.model,
    session?.modelProvider,
    session?.modelDisplayName,
    session?.modelOverrideSource,
    session?.runtimeSelectionLocked,
    session?.contextTokens,
    session?.agentRuntime?.id,
    isSessionRuntimePinned(session?.agentRuntime),
    defaults?.model,
    defaults?.modelProvider,
    defaults?.agentRuntime?.id,
    // Mutated in place by their owners.
    state.modelSelectionPolicy?.restricted,
    state.modelSelectionPolicy?.defaultModel,
    overrides?.[props.sessionKey],
    overrides !== undefined && Object.hasOwn(overrides, props.sessionKey),
    t("chat.modelControls.defaultWithModel"),
    t("chat.selectors.lockedSessionModel"),
  ] as const;
}

function readFastModeInputs(props: ModelControlsOptions, currentOverride: string) {
  const target = props.fastModeTarget ?? props.selectedSession;
  const defaults = props.sessionsResult?.defaults;
  return [
    props.modelCatalog,
    currentOverride,
    target?.model,
    target?.modelProvider,
    target?.agentRuntime?.id,
    target?.fastMode,
    target?.effectiveFastMode,
    defaults?.model,
    defaults?.modelProvider,
    props.connected,
    props.gatewayAvailable,
    props.loading,
  ] as const;
}

/**
 * What the model and the effort picker of a session offer, which choice is in effect, and why one
 * is blocked. The owner of the session passes its settings as `props`.
 *
 * Port of createChatModelControls in ui/src/pages/chat/components/chat-model-controls.tsx. Create
 * it in an injection context.
 */
export function createModelControls(props: Signal<ModelControlsOptions>): Signal<ModelControls> {
  const modelCatalog = computed(() => props().modelCatalog);
  const catalogIndex = computed(() => prepareChatModelCatalog(modelCatalog()));
  const selectCatalog = computed(() => prepareChatModelSelectCatalog(modelCatalog()));
  const selectionInputs = computed(() => readSelectionInputs(props()), { equal: sameValues });
  const selection = computed(() =>
    resolveSelection(selectionInputs(), catalogIndex(), selectCatalog()),
  );
  const fastModeInputs = computed(() => readFastModeInputs(props(), selection().currentOverride), {
    equal: sameValues,
  });
  const fastMode = computed(() => {
    i18nRevision();
    const [
      catalog,
      currentModelOverride,
      model,
      modelProvider,
      runtimeId,
      saved,
      effectiveFastMode,
      defaultModel,
      defaultProvider,
      connected,
      gatewayAvailable,
      loading,
    ] = fastModeInputs();
    return resolveChatFastModeSelectState({
      catalog,
      connected,
      currentModelOverride,
      fastModeTarget: {
        model,
        modelProvider,
        agentRuntime: runtimeId === undefined ? undefined : { id: runtimeId },
        fastMode: saved,
        effectiveFastMode,
      },
      gatewayAvailable,
      loading,
      sessionsResult: { defaults: { model: defaultModel, modelProvider: defaultProvider } },
    });
  });
  return computed(() => resolveModelControls(props(), selection(), fastMode()));
}

function resolveSelection(
  inputs: ReturnType<typeof readSelectionInputs>,
  catalog: ReturnType<typeof prepareChatModelCatalog>,
  selectCatalog: ReturnType<typeof prepareChatModelSelectCatalog>,
) {
  const [
    modelCatalog,
    policy,
    retired,
    initialized,
    modelSelectionTarget,
    agentDefaultModel,
    modelOverrides,
    sessionKey,
    modelSwitching,
    selectedRuntimeOverride,
    modelSelectionLocked,
    sessionRowCurrent,
    sessionModel,
    sessionProvider,
    sessionModelDisplayName,
    sessionOverrideSource,
    sessionRuntimeLocked,
    sessionContextTokens,
    sessionRuntimeId,
    sessionRuntimePinned,
    defaultsModel,
    defaultsProvider,
    defaultsRuntimeId,
  ] = inputs;
  const uninitialized = initialized === false;
  const catalogOwnsChoices = retired || uninitialized || policy?.restricted === true;
  const {
    currentOverride: rawCurrentOverride,
    defaultModel,
    defaultLabel,
    brandedLabel,
    modelOverrideSource,
    options: selectOptions,
  } = resolveChatModelSelectState(
    {
      activeSession: {
        model: sessionModel,
        modelProvider: sessionProvider,
        modelOverrideSource: sessionOverrideSource,
      },
      agentDefaultModel,
      chatModelCatalog: modelCatalog,
      modelOverrides: modelOverrides ?? {},
      sessionKey,
      sessionsResult: { defaults: { model: defaultsModel, modelProvider: defaultsProvider } },
      modelSelectionPolicy: policy,
      catalogRetired: retired,
      catalogInitialized: initialized,
    },
    selectCatalog,
  );
  const { currentOverride, selectedEntry, selectedAgentRuntime } = resolveChatModelTarget({
    current: retired ? "" : rawCurrentOverride,
    fallback: defaultModel,
    restricted: catalogOwnsChoices,
    locked: modelSelectionLocked,
    source: modelOverrideSource,
    runtime: selectedRuntimeOverride ?? sessionRuntimeId,
    runtimePinned: sessionRuntimePinned,
    entry: (value) => catalog.entry(value),
    catalog: modelCatalog,
  });
  const runtimeSelectionLocked = sessionRuntimeLocked === true;
  const currentProviderHint = sessionProvider ?? "";
  const defaultProviderHint = defaultsProvider ?? "";
  const defaultCatalogEntry = catalog.entry(defaultModel);
  const sessionModelValue = resolvePreferredServerChatModelValue(
    sessionModel,
    sessionProvider,
    modelCatalog,
  );
  const selectedValue = currentOverride || defaultModel;
  const labelValue =
    uninitialized && !retired && sessionRowCurrent ? rawCurrentOverride : selectedValue;
  const rowLabel =
    !selectedEntry && labelValue && labelValue === sessionModelValue
      ? sessionModelDisplayName?.trim()
      : undefined;
  const canonicalDefaultLabel = resolveChatModelPickerLabel(defaultCatalogEntry, defaultLabel);
  const pickerDefaultLabel =
    defaultModel && canonicalDefaultLabel !== defaultLabel
      ? t("chat.modelControls.defaultWithModel", { model: canonicalDefaultLabel })
      : defaultLabel;
  // A restricted session that pinned a runtime cannot return to "no choice".
  const defaultCommit =
    policy?.restricted && !currentOverride && sessionRuntimePinned ? defaultModel : "";

  const modelOptions = selectOptions.flatMap((option): ChatModelPickerOption[] => {
    const entry = catalog.entry(option.value);
    const isDefault =
      option.value === defaultModel || (entry !== undefined && entry === defaultCatalogEntry);
    const agentRuntime = entry?.agentRuntime;
    const agentRuntimeId =
      agentRuntime &&
      (agentRuntime.source === "model" ||
        agentRuntime.source === "provider" ||
        resolveModelRuntimeRoute(entry?.provider ?? "", agentRuntime.id))
        ? agentRuntime.id.trim()
        : undefined;
    const pickerOption: ChatModelPickerOption = {
      ...(entry?.runtimeChoices?.length && !runtimeSelectionLocked
        ? { agentRuntime: agentRuntime?.id ?? null, agentRuntimeId: agentRuntime?.id }
        : {}),
      catalogBacked: true,
      catalogName: entry?.name.trim(),
      family: modelMakerIconHint(entry),
      commitValue: isDefault ? defaultCommit : option.value,
      isDefault,
      value: option.value,
      label: resolveChatModelPickerLabel(entry, option.label),
      contextTokens: entry?.contextTokens,
      contextWindow: entry?.contextWindow,
      supportsAudio: entry?.input?.includes("audio"),
      supportsTools: entry?.supportsTools,
      recommended: entry?.recommended,
      disabled: option.disabled,
      unavailableReason: option.disabled ? option.unavailableReason : undefined,
      unavailableUntil: entry?.unavailableUntil,
      provider: catalog.provider(
        option.value,
        isDefault
          ? defaultProviderHint
          : option.value === currentOverride
            ? currentProviderHint
            : "",
      ),
    };
    if (entry?.providerName || entry?.providerIcon) {
      pickerOption.presentation = entry;
    }
    if (agentRuntimeId) {
      pickerOption.agentRuntimeId = agentRuntimeId;
    }
    if (isDefault && sessionRuntimePinned && resolveModelRuntimeRoute(pickerOption.provider)) {
      pickerOption.agentRuntimeId = defaultsRuntimeId?.trim() || undefined;
    }
    const choices = runtimeSelectionLocked ? [] : (entry?.runtimeChoices ?? []);
    return [
      pickerOption,
      ...choices
        .filter((choice) => choice.manualSelectionAllowed !== false)
        .map((choice): ChatModelPickerOption => ({
          catalogBacked: true,
          catalogName: pickerOption.catalogName,
          ...(pickerOption.presentation ? { presentation: pickerOption.presentation } : {}),
          family: pickerOption.family,
          value: option.value,
          commitValue: option.value,
          isDefault: false,
          label: resolveChatModelPickerLabel(entry, option.label, choice.agentRuntime.id),
          provider: pickerOption.provider,
          agentRuntime: choice.agentRuntime.id,
          runtimeOverride: choice.agentRuntime.id,
          agentRuntimeId: choice.agentRuntime.id,
          contextTokens: choice.contextTokens,
          contextWindow: choice.contextWindow,
          supportsAudio: choice.input?.includes("audio"),
          supportsTools: choice.supportsTools,
          disabled: choice.available === false,
          unavailableReason: choice.unavailableReason,
          unavailableUntil: choice.unavailableUntil,
          recommended: pickerOption.recommended,
        })),
    ];
  });
  const sessionModelPinned =
    sessionOverrideSource === "user" || (!runtimeSelectionLocked && sessionRuntimePinned);
  if (
    defaultModel &&
    (sessionModelPinned || policy?.restricted) &&
    !retired &&
    !uninitialized &&
    !modelOptions.some((option) => option.isDefault)
  ) {
    modelOptions.unshift({
      commitValue: defaultCommit,
      isDefault: true,
      value: defaultModel,
      label: formatPickerModelLabel(pickerDefaultLabel),
      provider: catalog.provider(defaultModel, defaultProviderHint),
    });
  }
  const currentCatalogEntry = catalog.entry(currentOverride);
  if (
    currentOverride &&
    (!catalogOwnsChoices || currentCatalogEntry) &&
    currentCatalogEntry?.manualSelectionAllowed !== false &&
    modelOptions.length > 0 &&
    !modelOptions.some((option) => option.value === currentOverride)
  ) {
    const unavailable = currentCatalogEntry?.available === false;
    modelOptions.push({
      commitValue: currentOverride,
      contextTokens: currentCatalogEntry?.contextTokens,
      contextWindow: currentCatalogEntry?.contextWindow,
      supportsAudio: currentCatalogEntry?.input?.includes("audio"),
      supportsTools: currentCatalogEntry?.supportsTools,
      disabled: unavailable,
      unavailableReason: unavailable ? currentCatalogEntry?.unavailableReason : undefined,
      isDefault: false,
      value: currentOverride,
      label: resolveChatModelPickerLabel(
        currentCatalogEntry,
        currentCatalogEntry?.name.trim() || rowLabel || currentOverride,
      ),
      provider: catalog.provider(currentOverride, currentProviderHint),
    });
  }
  const defaultRuntime = defaultCatalogEntry?.agentRuntime?.id ?? defaultsRuntimeId;
  const pickerValue =
    modelOverrideSource === null &&
    (!selectedAgentRuntime || selectedAgentRuntime === defaultRuntime)
      ? ""
      : currentOverride || defaultModel;
  const activeModelOption = modelOptions.find((option) =>
    isModelPickerOptionSelected(option, pickerValue, selectedAgentRuntime),
  );
  if (
    activeModelOption?.isDefault &&
    policy?.restricted &&
    rawCurrentOverride &&
    !currentOverride
  ) {
    activeModelOption.resetsHiddenModel = true;
  }
  const activeSessionModel = catalog.entry(sessionModelValue);
  const activeOptionModel = activeModelOption ? catalog.entry(activeModelOption.value) : undefined;
  const activeSessionRuntime = sessionRuntimeId?.trim().toLowerCase();
  const activeOptionRuntime = (
    resolveModelRuntimeEntry(activeOptionModel, activeModelOption?.agentRuntime)?.agentRuntime
      ?.id ?? (activeModelOption?.isDefault ? defaultsRuntimeId : undefined)
  )
    ?.trim()
    .toLowerCase();
  // The session knows its own budget better than the catalog, but only for the model it runs.
  if (
    !modelSwitching &&
    activeModelOption &&
    sessionContextTokens &&
    activeSessionRuntime &&
    activeSessionRuntime === activeOptionRuntime &&
    activeSessionModel !== undefined &&
    activeSessionModel === activeOptionModel
  ) {
    activeModelOption.contextTokens = sessionContextTokens;
  }
  const triggerRuntime = selectedAgentRuntime ?? defaultRuntime;
  const hiddenLockedModel =
    modelSelectionLocked === true && !currentOverride && !(uninitialized && rowLabel);
  const scopeLabel = SELECTION_SCOPE_LABELS.get(modelSelectionTarget ?? "");
  return {
    runtimeEntry: hiddenLockedModel
      ? undefined
      : resolveModelRuntimeEntry(selectedEntry, triggerRuntime),
    policy,
    retired,
    uninitialized,
    selectionScopeLabel: scopeLabel,
    currentOverride,
    defaultModel,
    modelOptions,
    activeModelOption,
    pickerValue,
    selectedAgentRuntime,
    sessionModelPinned,
    committedModelLabel: hiddenLockedModel
      ? t("chat.selectors.lockedSessionModel")
      : resolveChatModelPickerLabel(
          selectedEntry,
          formatPickerModelLabel(
            selectOptions.find((entry) => entry.value === currentOverride)?.label ??
              (currentCatalogEntry?.name.trim() || rowLabel || currentOverride || defaultLabel),
          ),
          currentOverride || defaultModel ? triggerRuntime : null,
        ),
    triggerBrandedLabel:
      brandedLabel && selectedEntry && (!modelSelectionLocked || currentOverride)
        ? resolveChatModelPickerLabel(selectedEntry, brandedLabel, triggerRuntime)
        : undefined,
  };
}

function resolveModelControls(
  props: ModelControlsOptions,
  selection: ReturnType<typeof resolveSelection>,
  currentFastMode: ReturnType<typeof resolveChatFastModeSelectState>,
): ModelControls {
  const {
    runtimeEntry,
    policy,
    retired,
    uninitialized,
    currentOverride,
    defaultModel,
    modelOptions,
    activeModelOption,
    sessionModelPinned,
  } = selection;
  const catalogState = props.modelCatalogState;
  const pendingProviders = Boolean(catalogState.pendingProviders?.length);
  const placement = props.selectedSession?.placement;
  const setupRequired =
    catalogState.hasSnapshot &&
    catalogState.status === "ready" &&
    !pendingProviders &&
    !policy?.restricted &&
    !(placement?.state === "active" && placement.inference === "worker") &&
    hasNoConnectedChatModel(props.modelCatalog, props.modelAuthStatusResult);
  const settingsPending = props.modelSwitching || props.modelSettingsPending === true;
  const thinking = resolveChatThinkingSelectState({
    catalog: props.modelCatalog,
    defaults: props.thinkingDefaults,
    session: props.thinkingSession,
    sessionKey: props.sessionKey,
    sessionsResult: props.sessionsResult,
  });
  const fastMode = { ...currentFastMode, ...props.fastModeDisplay };
  const catalogTriggerStatus =
    catalogState.status === "ready" && pendingProviders && modelOptions.length === 0
      ? undefined
      : retired
        ? resolveCatalogTriggerStatus(catalogState, 0)
        : policy?.restricted && !currentOverride && !defaultModel
          ? t(
              modelOptions.length
                ? "chat.modelControls.selectionRequired"
                : "chat.modelControls.noPermittedModels",
            )
          : resolveCatalogTriggerStatus(catalogState, modelOptions.length);
  const hasResolvableModel =
    catalogState.hasSnapshot &&
    catalogState.status !== "idle" &&
    activeModelOption?.disabled !== true &&
    modelOptions.some((option) => !option.disabled);
  // The session says its own effort before the catalog is there.
  const showPendingSessionEffort = Boolean(
    !catalogState.hasSnapshot &&
    !retired &&
    (catalogState.status === "loading" || catalogState.status === "idle") &&
    props.sessionRowCurrent &&
    !settingsPending &&
    props.selectedSession?.thinkingLevels?.length &&
    (thinking.selection.kind === "anchored" || thinking.options[0]?.value === ""),
  );
  const busy = props.sending || Boolean(props.activeRunId) || props.stream !== null;
  const blocked = !props.connected || props.modelSwitching || !props.gatewayAvailable;
  const settingsDisabled = blocked || settingsPending || props.loading;
  const effortDenied = Boolean(props.effortMutationDisabledReason);
  const thinkingSelectable =
    thinking.options.some((option) => option.value !== "") ||
    thinking.selection.source === "override";
  const contextWindowOwner =
    props.contextWindowTarget ?? props.selectedSession ?? props.sessionsResult?.defaults;
  const contextWindows = contextWindowOwner?.contextWindows ?? [];
  const defaultContextWindow = contextWindowOwner?.contextWindowDefault;
  const runtimeCurrent = !retired && !uninitialized && !settingsPending;
  const daybreak = resolveDaybreakAccessProgram(
    props.connected && catalogState.hasSnapshot && catalogState.status === "ready" && runtimeCurrent
      ? runtimeEntry?.availableAccessPrograms?.cyber
      : undefined,
    props.requestedAccessProgram ??
      (runtimeCurrent ? runtimeEntry?.cyberAccessProgramDefault : undefined),
  );
  const onAccessProgramSelect = daybreak.visible ? props.onAccessProgramSelect : undefined;
  const accessProgramDisabled =
    settingsDisabled || !hasResolvableModel || Boolean(props.accessProgramMutationDisabledReason);
  const fastModeDisabled = fastMode.disabled || settingsPending;
  const offersSetup = !policy?.restricted && !retired && !uninitialized;
  const account = props.accountSelection;
  return {
    showEffort:
      !setupRequired &&
      !(catalogState.hasSnapshot && modelOptions.length === 0 && !pendingProviders),
    model: {
      modelAuthStatusResult: props.modelAuthStatusResult,
      authProfileId: account?.kind === "automatic" ? undefined : account?.authProfileId,
      accountSection: props.renderAccountSection?.(currentOverride || defaultModel),
      contextWindow:
        contextWindows.length > 1
          ? {
              options: contextWindows,
              selected: contextWindowOwner?.contextWindow ?? defaultContextWindow ?? "",
              ...(defaultContextWindow ? { defaultId: defaultContextWindow } : {}),
              disabled:
                settingsDisabled || busy || Boolean(props.contextWindowMutationDisabledReason),
              onSelect: async (next, sessionKey) => {
                await props.onContextWindowSelect?.(next, sessionKey);
              },
            }
          : undefined,
      disabled: blocked || Boolean(props.modelMutationDisabledReason),
      disabledReason: props.modelMutationDisabledReason,
      modelCatalogState: catalogState,
      open: props.modelPickerOpen,
      modelSelectionLocked: props.modelSelectionLocked === true,
      selectionScopeDescription: policy?.restricted
        ? t("chat.modelControls.restrictedModelsHelp")
        : selection.selectionScopeLabel
          ? t(selection.selectionScopeLabel)
          : undefined,
      modelOptions:
        setupRequired && !sessionModelPinned
          ? modelOptions.filter((option) => !option.isDefault || option.unavailableReason)
          : modelOptions,
      targetGroups: props.modelPickerTargetGroups,
      selectedModelValue: selection.pickerValue,
      selectedAgentRuntime: selection.selectedAgentRuntime,
      sessionModelPinned,
      sessionKey: props.sessionKey,
      triggerModelLabel:
        props.initialDefaultsPending &&
        !currentOverride &&
        !defaultModel &&
        !props.modelSelectionLocked
          ? ""
          : formatPickerModelLabel(selection.committedModelLabel),
      triggerBrandedLabel: selection.triggerBrandedLabel,
      triggerModelValue: currentOverride || undefined,
      triggerStatusLabel: props.modelSelectionLocked
        ? undefined
        : setupRequired
          ? t("modelSetup.required.action")
          : catalogTriggerStatus,
      onModelSetup: offersSetup ? props.onModelSetup : undefined,
      onProviderSettings: offersSetup ? props.onProviderSettings : undefined,
      onOpen: props.onModelPickerOpen,
      onOpenChange: props.onModelPickerOpenChange,
      onModelSelect: async (next, sessionKey, agentRuntime) =>
        props.onModelSelect?.(next, sessionKey, agentRuntime),
      onTargetRetry: props.onModelPickerTargetRetry,
      onTargetSelect: props.onModelPickerTargetSelect,
    },
    effort: {
      accessProgram: onAccessProgramSelect
        ? {
            daybreak,
            disabled: accessProgramDisabled,
            sessionKey: props.sessionKey,
            onSelect: onAccessProgramSelect,
          }
        : undefined,
      disabled:
        settingsDisabled ||
        !hasResolvableModel ||
        ((effortDenied || (!thinkingSelectable && fastModeDisabled)) &&
          (!onAccessProgramSelect || accessProgramDisabled)),
      disabledReason: props.effortMutationDisabledReason,
      fastMode: { ...fastMode, disabled: fastModeDisabled || settingsDisabled || effortDenied },
      sessionKey: props.sessionKey,
      thinkingDisabled:
        settingsDisabled || effortDenied || !catalogState.hasSnapshot || !thinkingSelectable,
      thinking,
      onFastModeSelect: async (next, sessionKey) => props.onFastModeSelect?.(next, sessionKey),
      onThinkingSelect: async (next, sessionKey) => props.onThinkingSelect?.(next, sessionKey),
      reserved: !hasResolvableModel && !showPendingSessionEffort,
    },
  };
}
