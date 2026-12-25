import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { formatDurationHuman } from "@ui/lib/format-duration.ts";
import { formatContextTokenCapacity } from "@ui/lib/format.ts";
import { formatModelRuntimeLabel } from "@ui/lib/model-runtime-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  isModelPickerOptionSelected,
  type ChatModelPickerOption,
} from "@ui/pages/chat/components/chat-model-picker-options.ts";
import type { ContextWindowOptions } from "../context/context-window";
import { FAVORITES_GROUP, modelRowKey, type ModelGroup } from "./model-groups";
import type { ModelSearchRow } from "./model-search";

registerEnglishCatalog(registerModelControlsEnglish);

/** What the picker knows for all of its rows. */
export interface ModelRowScope {
  readonly disabled: boolean;
  readonly selectedModelValue: string;
  readonly selectedAgentRuntime?: string;
  readonly sessionModelPinned: boolean;
}

/** Port of optionPresentation in ui/src/pages/chat/components/chat-model-picker-options.tsx. */
export interface ModelRowPresentation {
  readonly selected: boolean;
  readonly label: string;
  readonly runtimeLabel: string;
  /** Explains the route and what the model cannot do. For the tooltip. */
  readonly detail: string;
  readonly chatOnlyHelp: string;
  readonly audioLabel: string;
  /** Sign-in is missing, or the model is cooling down. */
  readonly blocked: boolean;
  readonly needsAuth: boolean;
  readonly coolingDown: boolean;
  readonly cooldownUntil: number | undefined;
  /** The size of the context. */
  readonly meta: string;
  /** Set when the person can choose another context size on the row. */
  readonly contextWindow: ContextWindowOptions | undefined;
  readonly status: string;
  /** Choosing it does nothing. */
  readonly inert: boolean;
  readonly ariaLabel: string;
}

function contextMeta({ contextTokens: active, contextWindow: maximum }: ChatModelPickerOption) {
  if (active && maximum && active < maximum) {
    return t("chat.modelControls.contextActiveAndMax", {
      active: formatContextTokenCapacity(active, 0),
      maximum: formatContextTokenCapacity(maximum, 0),
    });
  }
  const capacity = active || maximum;
  return capacity ? formatContextTokenCapacity(capacity, 0) : "";
}

/** Leaves out what the heading of the list already says. */
export function formatModelLabel(label: string, heading: string | undefined): string {
  if (!heading) {
    return label;
  }
  const lowerLabel = label.toLowerCase();
  const lowerHeading = heading.toLowerCase();
  if (lowerLabel.startsWith(`${lowerHeading} `)) {
    return label.slice(heading.length + 1);
  }
  const suffix = [` (${lowerHeading})`, ` · ${lowerHeading}`].find((ending) =>
    lowerLabel.endsWith(ending),
  );
  return suffix ? label.slice(0, label.length - suffix.length) : label;
}

const blocksSelection = ({ disabled, unavailableReason }: ChatModelPickerOption) =>
  disabled === true &&
  (unavailableReason === "missing-auth" ||
    unavailableReason === "auth-failed" ||
    unavailableReason === "cooldown");

/** A disabled default can still be chosen to let go of a pinned model. */
const resetsPin = (entry: ChatModelPickerOption, scope: ModelRowScope) =>
  entry.isDefault && scope.sessionModelPinned;

const isInert = (entry: ChatModelPickerOption, scope: ModelRowScope) =>
  scope.disabled || blocksSelection(entry) || Boolean(entry.disabled && !resetsPin(entry, scope));

export function resolveModelRow(
  entry: ChatModelPickerOption,
  scope: ModelRowScope,
  options: {
    readonly heading?: string;
    readonly contextWindow?: ContextWindowOptions;
    /** The heading of the provider shows it already. */
    readonly hideCooldown?: boolean;
  } = {},
): ModelRowPresentation {
  const selected = isModelPickerOptionSelected(
    entry,
    scope.selectedModelValue,
    scope.selectedAgentRuntime,
  );
  const label = formatModelLabel(entry.label, options.heading);
  const runtime = formatModelRuntimeLabel(entry.provider, entry.agentRuntimeId, t);
  const runtimeLabel = runtime?.label ?? "";
  const chatOnlyHelp = entry.supportsTools === false ? t("chat.modelControls.chatOnlyHelp") : "";
  const blocked = blocksSelection(entry);
  const coolingDown = blocked && entry.unavailableReason === "cooldown";
  const needsAuth = blocked && !coolingDown;
  const context =
    selected && !coolingDown && (options.contextWindow?.options.length ?? 0) > 1
      ? options.contextWindow
      : undefined;
  const contextOption = context?.options.find((option) => option.id === context.selected);
  const audioLabel =
    entry.supportsAudio && !entry.disabled ? t("chat.modelControls.audioInput") : "";
  const status = coolingDown
    ? t("chat.modelControls.cooldownStatus")
    : needsAuth
      ? t("modelSetup.candidates.signInNeeded")
      : entry.unavailableReason === "unsupported-runtime"
        ? t("chat.modelControls.runtimeUnavailable")
        : "";
  return {
    selected,
    label,
    runtimeLabel,
    detail: [runtime?.detail, chatOnlyHelp].filter(Boolean).join(" "),
    chatOnlyHelp,
    audioLabel,
    blocked,
    needsAuth,
    coolingDown,
    cooldownUntil: coolingDown && !options.hideCooldown ? entry.unavailableUntil : undefined,
    meta: blocked ? "" : (contextOption?.label ?? contextMeta(entry)),
    contextWindow: contextOption ? context : undefined,
    status,
    inert: isInert(entry, scope),
    ariaLabel: [label, runtimeLabel, status, chatOnlyHelp, audioLabel].filter(Boolean).join(". "),
  };
}

/** The rest of a cooldown, or undefined when it is over. */
export function formatModelCooldown(until: number, now: number): string | undefined {
  const remaining = until - now;
  return remaining > 0
    ? t("chat.modelControls.cooldown", {
        time: formatDurationHuman(Math.ceil(remaining / 60_000) * 60_000),
      })
    : undefined;
}

/** The rows of the groups as the search sees them. Favorites appear once while it filters. */
export function modelSearchRows(
  groups: readonly (readonly [string, ModelGroup])[],
  scope: ModelRowScope,
  options: {
    readonly heading: (provider: string) => string | undefined;
    readonly filtering: boolean;
    readonly favorites: readonly string[];
    readonly modelOptions: readonly ChatModelPickerOption[];
    readonly defaultLabel: string;
  },
): ModelSearchRow[] {
  const starred = new Set(options.favorites);
  const catalogRefs = new Set(
    options.modelOptions.filter((entry) => entry.catalogBacked).map((entry) => entry.value),
  );
  const toRow = (
    entry: ChatModelPickerOption,
    provider: string,
    heading: string | undefined,
    more: boolean,
  ): ModelSearchRow => {
    const reference = entry.value;
    const alias = reference.replace(/-(?:\d{4}-\d{2}-\d{2}|\d{8})$/u, "");
    const selected = isModelPickerOptionSelected(
      entry,
      scope.selectedModelValue,
      scope.selectedAgentRuntime,
    );
    return {
      key: modelRowKey(entry, provider),
      provider,
      list: more ? `${provider}:more` : provider,
      more,
      name: formatModelLabel(entry.label, heading).toLocaleLowerCase(),
      catalogName: entry.catalogName,
      keywords: [
        entry.isDefault ? options.defaultLabel : "",
        formatModelRuntimeLabel(entry.provider, entry.agentRuntimeId)?.label ?? "",
        entry.agentRuntimeId,
      ]
        .join(" ")
        .toLocaleLowerCase(),
      providerLabel: providerDisplayLabel(entry.provider, entry.presentation).toLocaleLowerCase(),
      reference,
      modelId: reference.slice(reference.indexOf("/") + 1),
      preference: starred.has(reference)
        ? "favorite"
        : entry.recommended
          ? "recommended"
          : alias !== reference && catalogRefs.has(alias)
            ? "snapshot"
            : undefined,
      selected,
      hasShortcut: !selected,
      disabled: isInert(entry, scope),
    };
  };
  return groups
    .filter(([provider]) => provider !== FAVORITES_GROUP || !options.filtering)
    .flatMap(([provider, { lead, more }]) => {
      const heading = options.heading(provider);
      return [
        ...lead.map((entry) => toRow(entry, provider, heading, false)),
        ...more.map((entry) => toRow(entry, provider, heading, true)),
      ];
    });
}
