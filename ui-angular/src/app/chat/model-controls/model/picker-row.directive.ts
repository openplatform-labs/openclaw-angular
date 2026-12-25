import {
  afterNextRender,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { ModelPicker } from "./model-picker";
import type { PickerRowPlace } from "./picker-window";

/** A row of the long list, where it belongs: `<div [appPickerRowPlace]="place" [picker]="picker">`. */
@Directive({
  selector: "[appPickerRowPlace]",
  host: {
    class: "chat-controls__model-virtual-row",
    "[attr.data-index]": "place().index",
    "[attr.data-chat-model-heading]": "place().sticky ? '' : null",
    "[style.transform]": "place().sticky ? null : 'translateY(' + place().top + 'px)'",
  },
})
export class PickerRowPlaceDirective {
  readonly place = input.required<PickerRowPlace>({ alias: "appPickerRowPlace" });
  readonly picker = input.required<ModelPicker>();

  constructor() {
    const element = inject<ElementRef<HTMLDivElement>>(ElementRef).nativeElement;
    let release: (() => void) | undefined;
    afterNextRender(() => {
      release = untracked(this.picker).measureRow(element);
    });
    inject(DestroyRef).onDestroy(() => release?.());
  }
}

/** The part of a row that takes the focus and the choice: `[appPickerRow]="row.key"`. */
@Directive({ selector: "[appPickerRow]" })
export class PickerRowDirective {
  readonly key = input.required<string>({ alias: "appPickerRow" });
  readonly picker = input.required<ModelPicker>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const key = this.key();
      const picker = this.picker();
      onCleanup(untracked(() => picker.registerRow(key, element)));
    });
  }
}
