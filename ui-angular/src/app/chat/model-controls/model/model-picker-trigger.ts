import {
  hasProviderBrandIcon,
  providerDisplayLabel,
  type ProviderPresentation,
} from "@ui/components/provider-icon-data.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  compactModelOptionName,
  hasModelPickerOptions,
  isModelPickerOptionSelected,
} from "@ui/pages/chat/components/chat-model-picker-options.ts";
import type { ModelPickerOptions } from "./model-picker-types";

registerEnglishCatalog(registerModelControlsEnglish);

export interface ModelPickerTrigger {
  /** "setup" is a button that opens the model settings: there is nothing to pick. */
  readonly kind: "picker" | "setup";
  /** Empty while the default model is not known yet. */
  readonly label: string;
  readonly ariaLabel: string;
  readonly ariaDescription: string | undefined;
  readonly disabled: boolean;
  readonly locked: boolean;
  /** The catalog is known and has no model. */
  readonly empty: boolean;
  readonly icon:
    | {
        readonly provider: string;
        readonly presentation: ProviderPresentation | undefined;
        readonly family: string | undefined;
        /** The name does not say the provider, so the icon has to. */
        readonly disambiguates: boolean;
      }
    | undefined;
  /** The chosen context size, when it is not the usual one. */
  readonly contextBadge: string | undefined;
}

/** Port of the button in ui/src/pages/chat/components/chat-model-picker.tsx. */
export function resolveModelPickerTrigger(options: ModelPickerOptions): ModelPickerTrigger {
  const { modelCatalogState: catalog, triggerModelValue, triggerStatusLabel, disabled } = options;
  if (
    catalog?.status === "ready" &&
    catalog.hasSnapshot &&
    !catalog.pendingProviders?.length &&
    !hasModelPickerOptions(options) &&
    (!options.accountSection ||
      options.accountSection.viewProps(0).selectionKind === "automatic") &&
    !options.modelSelectionLocked &&
    options.onModelSetup
  ) {
    const label = t("modelSetup.required.action");
    return {
      kind: "setup",
      label,
      ariaLabel: label,
      ariaDescription: options.disabledReason,
      disabled,
      locked: false,
      empty: true,
      icon: undefined,
      contextBadge: undefined,
    };
  }
  const model =
    triggerModelValue === ""
      ? undefined
      : options.modelOptions.find((option) =>
          isModelPickerOptionSelected(
            option,
            triggerModelValue ?? options.selectedModelValue,
            options.selectedAgentRuntime,
          ),
        );
  const hasOwnIcon =
    model !== undefined &&
    !triggerStatusLabel &&
    (hasProviderBrandIcon(model.provider) || model.presentation?.providerIcon !== undefined);
  const brandedLabel = hasOwnIcon ? options.triggerBrandedLabel : undefined;
  const showIcon =
    model !== undefined &&
    !triggerStatusLabel &&
    (hasOwnIcon ||
      model.presentation !== undefined ||
      (model.family !== undefined && hasProviderBrandIcon(model.family)));
  const triggerLabel = triggerStatusLabel ?? options.triggerModelLabel;
  const label = brandedLabel ?? triggerLabel;
  const name =
    brandedLabel && model
      ? `${brandedLabel} · ${providerDisplayLabel(model.provider, model.presentation)}`
      : triggerLabel;
  const detail =
    name && model?.supportsTools === false ? `${name} · ${t("chat.modelControls.chatOnly")}` : name;
  const { contextWindow, selectionScopeDescription: scope } = options;
  return {
    kind: "picker",
    label: label && model && showIcon ? compactModelOptionName(model, label) : label,
    ariaLabel: `${t("chat.selectors.model")}${detail ? `: ${detail}` : ""}${scope ? `. ${scope}` : ""}`,
    ariaDescription: options.disabledReason,
    disabled,
    locked: options.modelSelectionLocked,
    empty: catalog?.hasSnapshot === true && options.modelOptions.length === 0,
    icon:
      model && showIcon
        ? {
            provider: model.provider,
            presentation: model.presentation,
            family: model.family,
            disambiguates: Boolean(brandedLabel),
          }
        : undefined,
    contextBadge:
      contextWindow && contextWindow.selected !== contextWindow.defaultId
        ? contextWindow.options.find((option) => option.id === contextWindow.selected)?.label
        : undefined,
  };
}
