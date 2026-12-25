import { computed, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import type { CyberAccessProgram } from "@ui/api/types.ts";
import { registerModelControlsEnglish } from "@ui/i18n/locales/en-model-controls.ts";
import type { resolveDaybreakAccessProgram } from "@ui/lib/chat/daybreak-access-program.ts";
import type {
  ChatFastModeSelectState,
  ChatFastModeSelectValue,
} from "@ui/lib/chat/model-select-state.ts";
import type { ChatThinkingSelectState } from "@ui/lib/chat/thinking.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { formatEffortLabel } from "./effort-label";

registerEnglishCatalog(registerModelControlsEnglish);

export interface AccessProgramOptions {
  readonly daybreak: ReturnType<typeof resolveDaybreakAccessProgram>;
  readonly disabled: boolean;
  readonly sessionKey: string;
  readonly onSelect: (value: CyberAccessProgram, sessionKey: string) => unknown;
}

/** Port of ChatEffortPickerParams in ui/src. */
export interface EffortPickerOptions {
  readonly accessProgram?: AccessProgramOptions;
  readonly disabled: boolean;
  readonly disabledReason?: string;
  readonly fastMode: ChatFastModeSelectState;
  readonly sessionKey: string;
  readonly thinkingDisabled: boolean;
  readonly thinking: ChatThinkingSelectState;
  readonly onFastModeSelect: (
    value: ChatFastModeSelectValue,
    sessionKey: string,
  ) => Promise<unknown>;
  readonly onThinkingSelect: (value: string, sessionKey: string) => Promise<unknown>;
  /** Keeps the room of the picker while the model is not known yet. */
  readonly reserved?: boolean;
}

export type EffortStop = { readonly value: string; readonly label: string };

export interface EffortPickerView {
  /** Null shows the speed only. */
  readonly gauge: {
    /** From 0 to 1. */
    readonly fraction: number;
    /** Of the needle, in degrees. */
    readonly angle: number;
    readonly off: boolean;
    readonly ultra: boolean;
  } | null;
  readonly speed: "fast" | "ultrafast" | null;
  readonly text: string;
  readonly label: string;
  readonly title: string;
  readonly disabled: boolean;
  readonly disabledReason: string | undefined;
  readonly reserved: boolean;
}

const labelOf = (stop: EffortStop) => formatEffortLabel(stop.label);

/** The levels, and which one is in use. */
function resolveEffort({ thinking }: Pick<EffortPickerOptions, "thinking">) {
  const { selection, inherited, options: stops } = thinking;
  const overridden = selection.source === "override";
  const text = formatEffortLabel(selection.displayLabel);
  const off = selection.value === "off";
  return {
    stops: stops.map((stop): EffortStop => ({ value: stop.value, label: labelOf(stop) })),
    index: selection.kind === "anchored" ? selection.index : 0,
    /** The level in use is none of the levels of the model. */
    unanchored: selection.kind === "unanchored",
    overridden,
    /** The level that the session has set, or nothing while it follows the default. */
    saved: overridden ? selection.value : "",
    text,
    spoken:
      overridden || !inherited.named
        ? text
        : t("chat.modelControls.defaultWithLevel", {
            level: formatEffortLabel(inherited.displayLabel),
          }),
    off,
    ultra: selection.kind === "anchored" && selection.value === "ultra",
    fraction:
      off || selection.kind === "unanchored"
        ? 0
        : stops.length > 1
          ? selection.index / (stops.length - 1)
          : 1,
  };
}

/** Null when the model has neither levels nor a speed. */
export function resolveEffortPicker(options: EffortPickerOptions): EffortPickerView | null {
  const { fastMode } = options;
  const effort = resolveEffort(options);
  const hasLevels = effort.stops.length > 0;
  if (!options.reserved && !hasLevels && !fastMode.supported && !options.accessProgram) {
    return null;
  }
  const ultrafast = fastMode.currentOverride === "ultrafast";
  const speed = ultrafast
    ? t("chat.modelControls.ultrafast")
    : fastMode.currentOverride === "auto"
      ? fastMode.label
      : t("chat.modelControls.fast");
  const describe = (label: string) => {
    const state = !hasLevels
      ? `${label}: ${fastMode.label}`
      : fastMode.active
        ? `${label} · ${speed}`
        : fastMode.selectionUnavailable
          ? `${label} · ${fastMode.label}`
          : label;
    return fastMode.hint ? `${state} · ${fastMode.hint}` : state;
  };
  const text = hasLevels ? effort.text : t("chat.modelControls.speed");
  const title = describe(text);
  return {
    gauge: hasLevels
      ? {
          fraction: effort.fraction,
          angle: -120 + effort.fraction * 240,
          off: effort.off,
          ultra: effort.ultra,
        }
      : null,
    speed: fastMode.active ? (ultrafast ? "ultrafast" : "fast") : null,
    text,
    label: hasLevels ? `${t("chat.selectors.thinkingLevel")}: ${describe(effort.spoken)}` : title,
    title: options.disabledReason ?? title,
    disabled: options.disabled,
    disabledReason: options.disabledReason,
    reserved: options.reserved === true,
  };
}

export interface SpeedOption {
  readonly value: ChatFastModeSelectValue;
  readonly label: string;
  readonly fast: "fast" | "ultrafast" | null;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly reason: string | undefined;
}

/** Empty when the model has no speed to choose. */
export function resolveSpeedOptions(mode: ChatFastModeSelectState): readonly SpeedOption[] {
  if (!mode.supported) {
    return [];
  }
  const ultrafast = mode.currentOverride === "ultrafast";
  const selected = mode.selectionUnavailable
    ? undefined
    : mode.currentOverride === "auto"
      ? "auto"
      : ultrafast
        ? "ultrafast"
        : mode.active
          ? "on"
          : "off";
  const option = (
    value: ChatFastModeSelectValue,
    label: string,
    fast: SpeedOption["fast"],
    unavailable = false,
  ): SpeedOption => ({
    value,
    label,
    fast,
    selected: value === selected,
    disabled: mode.disabled || unavailable,
    reason: unavailable ? t("chat.modelControls.ultrafastUnavailable") : undefined,
  });
  return [
    option("off", t("chat.modelControls.standard"), null),
    ...(mode.fastUnavailable || mode.nextValue === ""
      ? []
      : [option("on", t("chat.modelControls.fast"), "fast")]),
    ...(mode.ultrafastSupported === true || ultrafast
      ? [
          option(
            "ultrafast",
            t("chat.modelControls.ultrafast"),
            "ultrafast",
            !mode.ultrafastSupported,
          ),
        ]
      : []),
  ];
}

export interface EffortPanelView {
  readonly label: string;
  readonly access: AccessProgramView | null;
  /** Null without levels. */
  readonly effort: {
    readonly stops: readonly EffortStop[];
    /** The level that is shown: the one under the pointer while the slider moves. */
    readonly index: number;
    /** Where the thumb is, also between two levels. */
    readonly position: number;
    readonly text: string;
    /** Spoken by the slider. */
    readonly valueText: string;
    /** Follows the default. The view shows it quieter. */
    readonly inherited: boolean;
    /** No level is filled, because the one in use is not one of the model. */
    readonly unanchored: boolean;
    readonly previewing: boolean;
    readonly disabled: boolean;
  } | null;
  readonly speeds: readonly SpeedOption[];
}

export interface AccessProgramView {
  readonly label: string;
  readonly caption: string | undefined;
  /** The Gateway requires it. */
  readonly requiredHint: string | undefined;
  readonly showsHint: boolean;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly saving: boolean;
}

export interface EffortPanel {
  readonly view: Signal<EffortPanelView>;
  /** The slider moves. Nothing is saved. */
  preview(position: number): void;
  /** The slider was let go. */
  commit(position: number): void;
  /** Leaves the slider without a change. */
  cancelPreview(): void;
  /** Arrows, Page Up and Down, Home and End move by a level and save it. */
  keydown(event: KeyboardEvent, rightToLeft: boolean): void;
  selectSpeed(value: ChatFastModeSelectValue): void;
  /** False when there is no program to turn on. */
  toggleAccess(checked: boolean): boolean;
}

const PROGRAM_LABELS = {
  daybreak_blue: "chat.modelControls.daybreakBlueShort",
  daybreak_red: "chat.modelControls.daybreakRedShort",
} as const satisfies Record<Exclude<CyberAccessProgram, "standard">, string>;

function resolveAccessProgram(options: AccessProgramOptions, saving: boolean): AccessProgramView {
  const { program, checked, locked, remap } = options.daybreak;
  const requiredHint = locked ? t("chat.modelControls.daybreakRequired") : undefined;
  return {
    label: t("chat.modelControls.daybreak"),
    caption: checked && program ? t(PROGRAM_LABELS[program]) : undefined,
    requiredHint,
    showsHint: remap !== undefined && requiredHint !== undefined,
    checked,
    disabled: options.disabled || saving || (locked && checked),
    saving,
  };
}

/**
 * The panel of the effort picker. A level that is only previewed stays while other values of the
 * session change, and is dropped with the session.
 *
 * Port of ui/src/pages/chat/components/chat-effort-picker-panel.tsx and
 * chat-access-program-control.tsx without their animations.
 */
export function createEffortPanel(options: Signal<EffortPickerOptions>): EffortPanel {
  const effort = computed(() => resolveEffort(options()));
  const sessionKey = computed(() => options().sessionKey);
  const position = linkedSignal<string, number | null>({
    source: sessionKey,
    computation: () => null,
  });
  /** The thumb stays where it was let go until the session reports a level. */
  const released = linkedSignal<string, number | null>({
    source: () => `${sessionKey()}:${effort().index}`,
    computation: () => null,
  });
  const saves = signal(0);
  const stopAt = (value: number) => effort().stops[Math.round(value)];

  const preview = (value: number) => {
    if (stopAt(value)) {
      position.set(value);
    }
  };
  const commit = (value: number) => {
    const { thinkingDisabled, onThinkingSelect } = options();
    const { stops, unanchored, saved } = effort();
    const stop = stopAt(value);
    position.set(null);
    released.set(stop ? Math.round(value) : null);
    // The only level is a button, which has nothing to do while that level is in use.
    const inUse = stops.length === 1 && !unanchored;
    if (!thinkingDisabled && stop && !inUse && stop.value !== saved) {
      void onThinkingSelect(stop.value, sessionKey());
    }
  };
  const nextIndex = (key: string, rightToLeft: boolean): number | undefined => {
    const current = Math.round(position() ?? released() ?? effort().index);
    const last = effort().stops.length - 1;
    switch (key) {
      case "Home":
        return 0;
      case "End":
        return last;
      case "ArrowUp":
      case "PageUp":
      case rightToLeft ? "ArrowLeft" : "ArrowRight":
        return Math.min(last, current + 1);
      case "ArrowDown":
      case "PageDown":
      case rightToLeft ? "ArrowRight" : "ArrowLeft":
        return Math.max(0, current - 1);
      default:
        return undefined;
    }
  };

  const view = computed((): EffortPanelView => {
    const current = options();
    const { stops, index, unanchored, overridden, text, spoken } = effort();
    const moved = position();
    const shown = moved === null ? undefined : stopAt(moved);
    return {
      label: t(stops.length > 0 ? "chat.modelControls.effort" : "chat.modelControls.fastMode"),
      access: current.accessProgram
        ? resolveAccessProgram(current.accessProgram, saves() > 0)
        : null,
      effort:
        stops.length > 0
          ? {
              stops,
              index: shown && moved !== null ? Math.round(moved) : index,
              position: shown && moved !== null ? moved : (released() ?? index),
              text: shown?.label ?? text,
              valueText: shown?.label ?? spoken,
              inherited: !shown && !overridden,
              unanchored: !shown && unanchored,
              previewing: shown !== undefined,
              disabled: current.thinkingDisabled,
            }
          : null,
      speeds: resolveSpeedOptions(current.fastMode),
    };
  });

  return {
    view,
    preview: (value) => untracked(() => preview(value)),
    commit: (value) => untracked(() => commit(value)),
    cancelPreview: () => {
      position.set(null);
      released.set(null);
    },
    keydown: (event, rightToLeft) =>
      untracked(() => {
        const next = options().thinkingDisabled ? undefined : nextIndex(event.key, rightToLeft);
        if (next !== undefined) {
          event.preventDefault();
          commit(next);
        }
      }),
    selectSpeed: (value) =>
      untracked(() => {
        const { fastMode, onFastModeSelect } = options();
        const option = resolveSpeedOptions(fastMode).find((entry) => entry.value === value);
        if (option && !option.disabled && value !== fastMode.persistedOverride) {
          void onFastModeSelect(value, sessionKey());
        }
      }),
    toggleAccess: (checked) =>
      untracked(() => {
        const { accessProgram } = options();
        const program = checked ? accessProgram?.daybreak.program : "standard";
        if (
          !accessProgram ||
          !program ||
          resolveAccessProgram(accessProgram, saves() > 0).disabled
        ) {
          return false;
        }
        const finish = () => saves.update((count) => count - 1);
        saves.update((count) => count + 1);
        void Promise.resolve(accessProgram.onSelect(program, accessProgram.sessionKey)).then(
          finish,
          finish,
        );
        return true;
      }),
  };
}
