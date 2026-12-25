import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { ModalActions } from "../dialogs/modal-actions";
import { StepContext } from "./step-context";

/** The buttons of a step, after those of the owner. In a dialog they are its actions. */
@Component({
  selector: "app-step-actions",
  imports: [ModalActions, NgTemplateOutlet],
  template: `
    <ng-template #buttons>
      <ng-container [ngTemplateOutlet]="context.leading() ?? null" />
      <ng-content />
    </ng-template>
    @if (context.presentation() === "embedded") {
      <div [class.end]="context.leading()">
        <ng-container [ngTemplateOutlet]="buttons" />
      </div>
    } @else {
      <openclaw-modal-actions>
        <ng-container [ngTemplateOutlet]="buttons" />
      </openclaw-modal-actions>
    }
  `,
  styles: `
    /* The actions stick to the end of the dialog, so no box may stand between them. */
    :host {
      display: contents;
    }

    openclaw-modal-actions {
      margin-block-start: auto;
    }

    div {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    .end {
      justify-content: flex-end;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StepActions {
  protected readonly context = inject(StepContext);
}
