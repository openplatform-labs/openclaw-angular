import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { DialogHeader } from "../../../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import type { createTemplateAutomationView } from "../template-detail";

/** When an automation of a template runs, and what it asks. */
@Component({
  selector: "app-template-automation-dialog",
  imports: [DialogHeader, IconDirective, ModalDialog],
  template: `
    @if (selected(); as automation) {
      <openclaw-modal-dialog
        [label]="automation.name"
        [description]="automation.summary"
        (modalCancel)="view().close()"
      >
        <article class="oc-dialog">
          <openclaw-dialog-header
            [description]="automation.summary"
            (closeRequest)="view().close()"
          >
            <span dialogTitle class="title">
              <span class="tile" aria-hidden="true"><svg [appIcon]="clock"></svg></span>
              {{ automation.name }}
            </span>
          </openclaw-dialog-header>
          <div class="oc-dialog__body template-automation-message">{{ automation.message }}</div>
        </article>
      </openclaw-modal-dialog>
    }
  `,
  styleUrl: "./content-dialog.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateAutomationDialog {
  readonly view = input.required<ReturnType<typeof createTemplateAutomationView>>();
  protected readonly clock = iconFor("clock");
  protected readonly selected = computed(() => {
    const view = this.view();
    const item = view.selected();
    return item && { name: item.name, message: item.message, summary: view.summary(item) };
  });
}
