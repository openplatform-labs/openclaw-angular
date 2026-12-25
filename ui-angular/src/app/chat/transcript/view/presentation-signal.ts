import { computed, type Signal } from "@angular/core";
import { PRESENTATION_CHANGED_EVENT, type PresentationValue } from "@ui/lib/presentation.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { AdapterOptions } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";

/** Follows a value that ui/src uses for "on screen": a boolean, or an owner that announces it. */
export function presentationSignal(
  source: () => PresentationValue,
  options?: AdapterOptions,
): Signal<boolean> {
  const presented = ownerSignal(
    source,
    {
      read: (value) => (typeof value === "boolean" ? value : value.isPresented()),
      subscribe: (value, notify) =>
        typeof value === "boolean"
          ? undefined
          : listen(value.owner, PRESENTATION_CHANGED_EVENT, notify),
    },
    options,
  );
  return computed(() => presented());
}
