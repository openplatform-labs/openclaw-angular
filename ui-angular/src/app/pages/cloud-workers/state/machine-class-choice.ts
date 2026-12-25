import { computed, linkedSignal, signal } from "@angular/core";
import type { PickerOption } from "@ui/components/select-picker-types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { unusedOptionValue } from "../../worktrees/state/reference-choice";

/** Picks an advertised machine class, or takes any class the provider may know. */
export function createMachineClassChoice(source: {
  value: () => string;
  options: () => readonly PickerOption[];
  /** A change leaves custom entry. */
  scope: () => unknown;
  onChange: (value: string) => void;
}) {
  const custom = linkedSignal({ source: source.scope, computation: () => false });
  const focusRequests = signal(0);
  const customValue = computed(() =>
    unusedOptionValue("__custom_class__", source.value(), source.options()),
  );
  const showPicker = computed(() => source.options().length > 0);
  return {
    showPicker,
    showInput: computed(() => custom() || !showPicker()),
    selected: computed(() => (custom() ? customValue() : source.value())),
    options: computed<readonly PickerOption[]>(() => {
      const value = source.value();
      const known = source.options();
      return [
        ...known,
        ...(known.some((option) => option.value === value) ? [] : [{ value, label: value }]),
        { value: customValue(), label: t("cloudWorkersPage.fields.customMachineClass") },
      ];
    }),
    /** Rises when focus and the text selection belong in the input. */
    focusRequests: focusRequests.asReadonly(),
    select(value: string): void {
      if (value === customValue()) {
        custom.set(true);
        focusRequests.update((count) => count + 1);
      } else {
        custom.set(false);
        source.onChange(value);
      }
    },
    /** Typing keeps the input open when classes are advertised meanwhile. */
    input(value: string): void {
      custom.set(true);
      source.onChange(value);
    },
  };
}
