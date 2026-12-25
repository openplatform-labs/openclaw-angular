import { computed, effect, signal, type Signal } from "@angular/core";
import type { ChatModelPickerTargetGroup } from "@ui/pages/chat/components/chat-model-picker-options.ts";

export type TargetGroupState = "loading" | "ready" | "error";

/** Whether the choices of each group have arrived. A new completion starts over. */
export function createTargetGroupStates(
  groups: () => readonly ChatModelPickerTargetGroup[] | undefined,
): Signal<(group: ChatModelPickerTargetGroup) => TargetGroupState> {
  const settled = new WeakMap<object, "ready" | "error">();
  const watched = new WeakSet<object>();
  const changed = signal(0);
  effect(() => {
    for (const { completion } of groups() ?? []) {
      if (watched.has(completion)) {
        continue;
      }
      watched.add(completion);
      const settle = (state: "ready" | "error") => {
        settled.set(completion, state);
        changed.update((count) => count + 1);
      };
      completion.promise.then(
        () => settle("ready"),
        () => settle("error"),
      );
    }
  });
  return computed(() => {
    changed();
    return (group) => settled.get(group.completion) ?? "loading";
  });
}
