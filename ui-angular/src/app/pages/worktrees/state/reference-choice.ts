import { computed, linkedSignal, signal, type Signal } from "@angular/core";
import type { PickerOption } from "@ui/components/select-picker-types.ts";

export type ReferenceChoiceOptions = {
  value: () => string;
  options: () => readonly PickerOption[];
  emptyLabel: () => string;
  customLabel: () => string;
  /** A change leaves custom entry: another connection or repository. */
  scope: () => unknown;
  onInput: (value: string) => void;
  onCommit?: () => void;
};

export type ReferenceChoice = {
  /** Show the free-text field next to the picker. */
  readonly custom: Signal<boolean>;
  readonly selected: Signal<string>;
  readonly options: Signal<readonly PickerOption[]>;
  /** Rises when focus and the text selection belong in the free-text field. */
  readonly focusRequests: Signal<number>;
  select(this: void, value: string): void;
  /** Every keystroke in the free-text field. */
  input(this: void, value: string): void;
  /** The free-text field was left or confirmed. */
  commit(this: void): void;
};

export function unusedOptionValue(base: string, value: string, options: readonly PickerOption[]) {
  let unused = base;
  while (unused === value || options.some((option) => option.value === unused)) {
    unused += "_";
  }
  return unused;
}

/** A picker of known references that also accepts one the gateway did not list. */
export function createReferenceChoice(source: ReferenceChoiceOptions): ReferenceChoice {
  const custom = linkedSignal({ source: source.scope, computation: () => false });
  const focusRequests = signal(0);
  const customValue = computed(() =>
    unusedOptionValue("__custom_reference__", source.value(), source.options()),
  );
  return {
    custom: custom.asReadonly(),
    selected: computed(() => (custom() ? customValue() : source.value())),
    options: computed(() => {
      const value = source.value();
      const known = source.options();
      return [
        { value: "", label: source.emptyLabel() },
        ...known,
        ...(value && !known.some((option) => option.value === value)
          ? [{ value, label: value }]
          : []),
        { value: customValue(), label: source.customLabel() },
      ];
    }),
    focusRequests: focusRequests.asReadonly(),
    select: (value) => {
      if (value === customValue()) {
        custom.set(true);
        focusRequests.update((count) => count + 1);
        return;
      }
      custom.set(false);
      source.onInput(value);
      source.onCommit?.();
    },
    input: (value) => source.onInput(value),
    commit: () => source.onCommit?.(),
  };
}
