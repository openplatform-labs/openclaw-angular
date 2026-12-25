import { ChangeDetectionStrategy, Component, inject, input, output } from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ModalDialog } from "../../../../shared/dialogs/modal-dialog";
import { createTemplatesCatalog } from "../templates-catalog";
import { TEMPLATES_CATALOG } from "./catalog.token";
import { TemplatePreviewView } from "./preview-view";

registerEnglishCatalog(registerTemplatesEnglish);

/**
 * The template that a link in a message names. For the card that shows such links:
 *
 *     <app-template-reference …>
 *       <ng-template appTemplateReferenceDialog let-packageName let-closed="closed">
 *         <app-template-dialog [packageName]="packageName" (closed)="closed()" />
 *       </ng-template>
 *     </app-template-reference>
 */
@Component({
  selector: "app-template-dialog",
  imports: [ModalDialog, TemplatePreviewView, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      width="960px"
      [label]="'templatesCatalog.review' | t"
      (modalCancel)="cancel($event)"
    >
      <app-template-preview />
    </openclaw-modal-dialog>
  `,
  providers: [{ provide: TEMPLATES_CATALOG, useFactory: () => inject(TemplateDialog).catalog }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateDialog {
  readonly packageName = input.required<string>();
  readonly closed = output();

  readonly catalog = createTemplatesCatalog({
    context: inject(APPLICATION_CONTEXT),
    target: () => ({ packageName: this.packageName() }),
    onClose: () => this.closed.emit(),
  });

  /** An agent that is being added needs its answer. */
  protected cancel(event: Event): void {
    if (this.catalog.applying()) {
      event.preventDefault();
    } else {
      this.closed.emit();
    }
  }
}
