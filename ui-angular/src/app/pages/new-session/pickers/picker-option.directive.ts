import { DestroyRef, Directive, ElementRef, inject } from "@angular/core";
import { injectPickerNavigation } from "../places/picker-navigation";

/** An option that the arrow keys of the search field reach. */
@Directive({ selector: "[appPickerOption]" })
export class PickerOption {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const release = injectPickerNavigation()?.attachOption(element);
    if (release) {
      inject(DestroyRef).onDestroy(release);
    }
  }
}
