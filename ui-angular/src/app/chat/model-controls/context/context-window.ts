import type { GatewayContextWindowOption } from "@ui/api/types.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerModelControlsEnglish);

/** Port of ChatContextWindowControlParams in ui/src. */
export interface ContextWindowOptions {
  readonly options: readonly GatewayContextWindowOption[];
  readonly selected: string;
  readonly defaultId?: string;
  readonly disabled: boolean;
  readonly onSelect: (next: string, sessionKey: string) => Promise<void>;
}

export interface ContextWindowControl {
  readonly text: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly options: readonly {
    readonly id: string;
    readonly label: string;
    readonly selected: boolean;
  }[];
  select(id: string): void;
}

/**
 * The size of the context of a model that has more than one, from small to large. Null while the
 * chosen size is not one of them. Port of chat-context-window-control.tsx in ui/src.
 */
export function resolveContextWindowControl(
  control: ContextWindowOptions,
  sessionKey: string,
): ContextWindowControl | null {
  const { options, selected, disabled } = control;
  const current = options.find((option) => option.id === selected);
  if (!current) {
    return null;
  }
  return {
    text: current.label,
    label: t("chat.modelControls.contextWindowAria", { state: current.label }),
    disabled,
    options: options
      .toSorted((left, right) => left.contextWindow - right.contextWindow)
      .map(({ id, label }) => ({ id, label, selected: id === selected })),
    select(id) {
      if (!disabled && id !== selected && options.some((option) => option.id === id)) {
        void control.onSelect(id, sessionKey);
      }
    },
  };
}
