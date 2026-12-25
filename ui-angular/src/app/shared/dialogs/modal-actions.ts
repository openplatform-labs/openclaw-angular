import { ChangeDetectionStrategy, Component } from "@angular/core";

/**
 * The buttons that end a dialog, after its content, status and errors. The dismissing button comes
 * first and the confirming one last, also when it is destructive. A button that submits stays in
 * its form.
 */
@Component({
  selector: "openclaw-modal-actions",
  template: "<ng-content />",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalActions {}
