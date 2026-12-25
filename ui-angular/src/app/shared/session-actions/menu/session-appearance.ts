import { computed, signal, type Signal } from "@angular/core";
import type {
  SessionManagementAction,
  SessionMenuActions,
  SessionMenuActionsState,
} from "@ui/components/session-menu-actions.ts";
import type { AppearanceChange } from "../../brand/appearance-picker";

type AppearanceState = Pick<SessionMenuActionsState, "actionDisabledReasons"> & {
  readonly session: Pick<SessionMenuActionsState["session"], "icon" | "color" | "label">;
};

/** The inputs and the output of `openclaw-appearance-picker` for one session. */
export type SessionAppearance = {
  readonly label: Signal<string>;
  readonly icon: Signal<string | null>;
  readonly color: Signal<string | null>;
  /** A text is the reason. */
  readonly iconDisabled: Signal<boolean | string>;
  readonly colorDisabled: Signal<boolean | string>;
  /** Another number each time the picker is shown. Create a new picker then: it starts over. */
  readonly generation: Signal<number>;
  change(change: AppearanceChange): void;
  prepare(): void;
  /** Call with the picker once it exists. Returns the cleanup. */
  attach(picker: { focusFirst(): void }): () => void;
  /** False without a picker. */
  focusFirst(): boolean;
};

export function createSessionAppearance(
  readState: () => AppearanceState,
  actions: Pick<SessionMenuActions, "actionDisabled" | "runAction">,
): SessionAppearance {
  const generation = signal(0);
  let attached: { focusFirst(): void } | undefined;
  const disabled = (kind: "set-icon" | "set-color") =>
    computed((): boolean | string =>
      actions.actionDisabled(kind)
        ? (readState().actionDisabledReasons[kind] ?? true)
        : false,
    );
  const action = ({ changed, color, icon }: AppearanceChange): SessionManagementAction => {
    switch (changed) {
      case "icon":
        return { kind: "set-icon", icon };
      case "color":
        return { kind: "set-color", color };
      case "reset":
        return { kind: "reset-appearance" };
      default:
        return changed satisfies never;
    }
  };
  return {
    label: computed(() => readState().session.label),
    icon: computed(() => readState().session.icon),
    color: computed(() => readState().session.color),
    iconDisabled: disabled("set-icon"),
    colorDisabled: disabled("set-color"),
    generation: generation.asReadonly(),
    change: (change) => actions.runAction(action(change)),
    prepare: () => generation.update((value) => value + 1),
    attach: (picker) => {
      attached = picker;
      return () => {
        if (attached === picker) {
          attached = undefined;
        }
      };
    },
    focusFirst: () => {
      attached?.focusFirst();
      return attached !== undefined;
    },
  };
}
