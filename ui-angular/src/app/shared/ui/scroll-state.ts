import { DestroyRef, Directive, effect, ElementRef, inject, input } from "@angular/core";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";

/**
 * Marks a scroll container with `data-scrollable`, `data-at-start` and `data-at-end`, for a shadow
 * or a fade at an edge that hides something. Changes no layout.
 */
@Directive({ selector: "[appScrollState]" })
export class ScrollStateDirective {
  /** "" means vertical. */
  readonly appScrollState = input<"" | "vertical" | "horizontal">("");

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const observation = observeScrollState(
        element,
        ({ scrollable, atStart, atEnd }) => {
          element.toggleAttribute("data-scrollable", scrollable);
          element.toggleAttribute("data-at-start", atStart);
          element.toggleAttribute("data-at-end", atEnd);
        },
        this.appScrollState() === "horizontal",
      );
      onCleanup(() => observation.disconnect());
    });
  }
}

/** Fades the end of one line of text, only when it does not fit: `<span appTextOverflow>…</span>`. */
@Directive({
  selector: "[appTextOverflow]",
  host: {
    "[style.overflow]": '"hidden"',
    "[style.white-space]": '"nowrap"',
  },
})
export class TextOverflowDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const fade = "var(--text-overflow-fade-width, 16px)";
    const observation = observeScrollState(
      element,
      ({ scrollable }) => {
        element.toggleAttribute("data-text-overflow", scrollable);
        const side = getComputedStyle(element).direction === "rtl" ? "left" : "right";
        element.style.maskImage = scrollable
          ? `linear-gradient(to ${side}, black calc(100% - ${fade}), transparent)`
          : "";
      },
      true,
      false,
    );
    // The observer follows the size of the element. Another text can leave that unchanged.
    const texts = new MutationObserver(observation.schedule);
    texts.observe(element, { characterData: true, childList: true, subtree: true });
    inject(DestroyRef).onDestroy(() => {
      texts.disconnect();
      observation.disconnect();
    });
  }
}
