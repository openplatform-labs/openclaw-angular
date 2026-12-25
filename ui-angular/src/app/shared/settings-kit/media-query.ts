import type { Signal } from "@angular/core";
import { storeSignal } from "../../core/state/store-signal";

/** The width from which rows put their control under the text, and choices stand below each other. */
export const NARROW = "(max-width: 640px)";

/** Follows a media query until the owner of the injection context is destroyed. */
export function mediaQuery(query: string): Signal<boolean> {
  const list = globalThis.matchMedia?.(query);
  return storeSignal(
    {
      subscribe: (listener) => {
        list?.addEventListener("change", listener);
        return () => list?.removeEventListener("change", listener);
      },
    },
    () => list?.matches ?? false,
    { equal: Object.is },
  );
}
