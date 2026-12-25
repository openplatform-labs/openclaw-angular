import { Directive } from "@angular/core";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";

/** For a field where Enter does something: Enter that ends a composition must not do it. */
@Directive({
  selector: "[appUsageImeField]",
  host: {
    "(compositionend)": "ended($event)",
    "(keyup)": "clear($event)",
    "(focusout)": "clear($event)",
  },
})
export class ImeField {
  protected readonly ended = recordCompositionEnd;
  protected readonly clear = clearCompositionEnd;
}

export const isPlainEnter = (event: KeyboardEvent) =>
  event.key === "Enter" && !isComposingKeyboardEvent(event);
