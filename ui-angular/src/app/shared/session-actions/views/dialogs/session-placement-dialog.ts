import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { SessionPlacementChoice } from "../../../../pages/sessions/state/operations/placement-choice";
import { ModalDialog } from "../../../dialogs/modal-dialog";
import { SessionPlacementPicker } from "../placement/session-placement-picker";
import { injectDialogState } from "./dialog-state";

/** Asks in a dialog where a session should run. */
@Component({
  selector: "openclaw-session-placement-dialog",
  imports: [SessionPlacementPicker],
  template: `<openclaw-session-placement-picker [choice]="choice" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionPlacementDialog {
  protected readonly choice = injectDialogState(SessionPlacementChoice);

  constructor() {
    inject(ModalDialog).width.set("440px");
  }
}
