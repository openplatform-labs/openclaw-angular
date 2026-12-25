import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TemplateDialog } from "../../../pages/templates/catalog/views/template-dialog";
import {
  TemplateReference,
  TemplateReferenceDialog,
} from "../../../shared/cards/template-reference";
import type { TemplateReferenceIntent } from "./transcript-surface";

/** The card and the dialog of a template link in a message. ChatThread loads it on first use. */
@Component({
  selector: "app-transcript-template-reference",
  imports: [TemplateDialog, TemplateReference, TemplateReferenceDialog],
  template: `
    <app-template-reference
      [intent]="intent()"
      [sessionKey]="sessionKey()"
      [presented]="presented()"
      (dismissed)="onDismissed()()"
    >
      <ng-template appTemplateReferenceDialog let-packageName let-closed="closed">
        <app-template-dialog [packageName]="packageName" (closed)="closed()" />
      </ng-template>
    </app-template-reference>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TranscriptTemplateReference {
  readonly intent = input.required<TemplateReferenceIntent>();
  readonly sessionKey = input.required<string>();
  readonly presented = input.required<boolean>();
  /** A function, because the import boundary passes inputs only. */
  readonly onDismissed = input.required<() => void>();
}
