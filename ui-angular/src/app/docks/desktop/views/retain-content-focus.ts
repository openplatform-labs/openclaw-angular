import {
  createReturningFocus as returningFocus,
  moveFocusToArea,
} from "../../../shared/panel/returning-focus";

/** The area around the controls, which is there in every state of the panel. */
const CONTENT = ".desktop-content";

/** Keeps the focus in the panel when an event takes away the button or the form that has it. */
export function retainContentFocus(event: Event): void {
  moveFocusToArea(event, CONTENT);
}

/** The same for a button that is only disabled for a while. Needs an injection context. */
export function createReturningFocus(ready: () => boolean): (event: Event) => void {
  return returningFocus(ready, CONTENT);
}
