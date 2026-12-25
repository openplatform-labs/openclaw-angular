import { Directive, effect, ElementRef, inject, InjectionToken, untracked } from "@angular/core";
import type { ScrollPortRef } from "./panel/panel-inputs";

/** The owner of the panel, which fades the edges of what scrolls in it on a phone. */
export const READER_SCROLL_PORT_REF = new InjectionToken<() => ScrollPortRef | undefined>(
  "ReaderScrollPortRef",
);

/** Reports its element as one that scrolls. */
@Directive({ selector: "[appReaderScrollPort]" })
export class ReaderScrollPort {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const ref = inject(READER_SCROLL_PORT_REF, { optional: true });
    effect((onCleanup) => {
      const register = ref?.();
      const release = untracked(() => register?.(element));
      if (release) {
        onCleanup(() => untracked(release));
      }
    });
  }
}
