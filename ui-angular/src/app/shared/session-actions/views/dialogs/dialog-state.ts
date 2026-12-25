import { inject } from "@angular/core";
import { DIALOG_REF } from "../../../../core/dialogs/dialog-ref";

/** The state that the dialog around this component was opened with. */
export function injectDialogState<State>(type: abstract new (...args: never[]) => State): State {
  const { data } = inject(DIALOG_REF);
  if (!(data instanceof type)) {
    throw new Error(`This dialog needs a ${type.name}.`);
  }
  return data;
}
