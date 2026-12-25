import { DestroyRef, Directive, inject, output } from "@angular/core";
import { recordCompositionEnd } from "@ui/lib/ime.ts";
import { HeaderSearchField } from "../../../shared/ui/header-search";
import { injectPickerNavigation } from "../places/picker-navigation";

/** The search field of a picker: it moves through the options while it keeps the focus. */
@Directive({
  selector: "input[appPickerSearch]",
  host: { "(keydown)": "keydown($event)", "(compositionend)": "recordCompositionEnd($event)" },
})
export class PickerSearch {
  /** A key that did not belong to the options. */
  readonly otherKey = output<KeyboardEvent>();
  protected readonly recordCompositionEnd = recordCompositionEnd;
  private readonly navigation = injectPickerNavigation();

  constructor() {
    const { element } = inject(HeaderSearchField);
    const release = this.navigation?.attachInput(element);
    if (release) {
      inject(DestroyRef).onDestroy(release);
    }
  }

  protected keydown(event: KeyboardEvent): void {
    if (!this.navigation?.keydown(event)) {
      this.otherKey.emit(event);
    }
  }
}
