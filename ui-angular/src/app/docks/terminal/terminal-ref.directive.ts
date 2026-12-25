import {
  Directive,
  ElementRef,
  inject,
  input,
  type OnChanges,
  type OnDestroy,
} from "@angular/core";

/**
 * Hands its element to one of the refs of the panel, and takes it back with undefined:
 *
 *     <div [terminalRef]="view().viewportRef"></div>
 */
@Directive({ selector: "[terminalRef]" })
export class TerminalRef<T extends HTMLElement> implements OnChanges, OnDestroy {
  readonly terminalRef = input.required<(element: T | undefined) => void>();
  readonly #element = inject<ElementRef<T>>(ElementRef).nativeElement;
  #given = false;

  ngOnChanges(): void {
    this.#given = true;
    this.terminalRef()(this.#element);
  }

  ngOnDestroy(): void {
    // Without a first render there is no ref to take the element back.
    if (this.#given) {
      this.terminalRef()(undefined);
    }
  }
}
