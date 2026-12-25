import { Directive, effect, ElementRef, inject, input } from "@angular/core";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";

/** Fades the edges of a list behind which more rows are. */
@Directive({ selector: "[appPickerScroll]" })
export class PickerScroll {
  /** The picker is open. */
  readonly presented = input.required<boolean>({ alias: "appPickerScroll" });
  /** What the rows depend on. */
  readonly content = input<unknown>(undefined, { alias: "appPickerScrollContent" });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      this.content();
      if (!this.presented()) {
        return;
      }
      const observation = observeScrollState(element, ({ atStart, atEnd }) => {
        element.toggleAttribute("data-fade-start", !atStart);
        element.toggleAttribute("data-fade-end", !atEnd);
      });
      onCleanup(() => observation.disconnect());
    });
  }
}
