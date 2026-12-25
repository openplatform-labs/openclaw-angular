import { DestroyRef, Directive, effect, ElementRef, inject, input } from "@angular/core";

/**
 * Puts the element with the rows, which the engine makes, in the place of this anchor. Use it on
 * an `<ng-container>` whose parent is the scrolling element, or a child of that element with the
 * class `chat-thread-content`: the engine finds its viewport that way.
 */
@Directive({ selector: "[transcriptRows]" })
export class TranscriptRowsDirective {
  readonly element = input.required<HTMLElement | undefined>({ alias: "transcriptRows" });
  readonly #anchor = inject<ElementRef<Node>>(ElementRef).nativeElement;
  #shown: HTMLElement | undefined;

  constructor() {
    effect(() => this.#show(this.element()));
    inject(DestroyRef).onDestroy(() => this.#show(undefined));
  }

  #show(element: HTMLElement | undefined): void {
    if (element !== this.#shown) {
      this.#shown?.remove();
      this.#shown = element;
    }
    if (element && element.nextSibling !== this.#anchor) {
      this.#anchor.parentNode?.insertBefore(element, this.#anchor);
    }
  }
}
