import {
  afterRenderEffect,
  booleanAttribute,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  output,
  untracked,
} from "@angular/core";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";
import { revealInScrollRegion } from "@ui/components/scroll-state.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { ListboxNavigation } from "./listbox-navigation";

/**
 * The scrolling list of a picker: the mouse highlights what is below it, and the keyboard scrolls to
 * what it highlights. Rows need `role="option"` and `data-value`, the highlighted one `data-active`.
 * `data-fade-start` and `data-fade-end` say where a fade can hint at more.
 */
@Directive({ selector: "[appPickerList]", exportAs: "pickerList" })
export class PickerList {
  readonly navigation = input.required<ListboxNavigation>({ alias: "appPickerList" });
  /** A closed list has no size, and nothing to scroll to. */
  readonly open = input.required<boolean>();
  /** The rows are those of a PickerWindow, which scrolls to them itself. */
  readonly windowed = input(false, { transform: booleanAttribute });
  readonly pointed = output();

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** True after the mouse highlighted a row: the list then must not scroll below it. */
  readonly pointing = () => this.usesPointer;
  private usesPointer = false;

  constructor() {
    const { element } = this;
    const usePointer = () => (this.usesPointer = true);
    // Not listeners of a template, because a scroll or a move of the mouse seldom changes anything.
    const stops = [
      listen(element, "scroll", usePointer, { passive: true }),
      listen(element, "pointermove", usePointer, true),
      listen(element, "mousemove", (event) => this.point(event.target)),
    ];
    const edges = observeScrollState(element, ({ scrollable, atStart, atEnd }) => {
      element.toggleAttribute("data-fade-start", scrollable && !atStart);
      element.toggleAttribute("data-fade-end", scrollable && !atEnd);
    });
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      edges.disconnect();
    });
    effect(() => {
      this.navigation().items();
      edges.schedule();
    });
    afterRenderEffect(() => {
      const navigation = this.navigation();
      navigation.highlighted();
      navigation.items();
      if (!this.open() || this.windowed() || this.usesPointer) {
        return;
      }
      const row = element.querySelector("[data-active]");
      if (row) {
        revealInScrollRegion(element, row);
      }
    });
  }

  useKeyboard(): void {
    this.usesPointer = false;
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  private point(target: EventTarget | null): void {
    this.usesPointer = true;
    this.pointed.emit();
    const navigation = untracked(this.navigation);
    const row = target instanceof Element ? target.closest<HTMLElement>('[role="option"]') : null;
    const value = row?.dataset["value"];
    if (value === undefined || value === untracked(navigation.highlighted)) {
      return;
    }
    if (!untracked(navigation.items).find((item) => item.value === value)?.disabled) {
      navigation.highlighted.set(value);
    }
  }
}
