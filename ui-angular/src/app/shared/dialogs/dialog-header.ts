import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconButton } from "../ui/icon-button";

/**
 * Title, description and close button of a dialog, styled by dialog-layout.css.
 *
 *     <openclaw-dialog-header [title]="tool.label" (closeRequest)="close()">
 *       <button dialogAction appIconButton [size]="28" ...></button>
 *       <code dialogDescription>{{ tool.id }}</code>
 *     </openclaw-dialog-header>
 */
@Component({
  selector: "openclaw-dialog-header",
  imports: [IconButton, TranslatePipe],
  template: `
    <h2 class="oc-dialog__title">{{ title() }}<ng-content select="[dialogTitle]" /></h2>
    <div class="oc-dialog__header-actions">
      <ng-content select="[dialogAction]" />
      @if (closable()) {
        <button
          appIconButton
          class="oc-dialog__close"
          [icon]="closeIcon"
          [size]="28"
          [label]="'common.close' | t"
          [tooltip]="false"
          [disabled]="closeDisabled()"
          (click)="closeRequest.emit()"
        ></button>
      }
    </div>
    <div class="oc-dialog__description">
      @if (description(); as text) {
        <p>{{ text }}</p>
      }
      <ng-content select="[dialogDescription]" />
    </div>
  `,
  host: { class: "oc-dialog__header" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogHeader {
  readonly title = input("");
  readonly description = input("");
  readonly closable = input(true);
  readonly closeDisabled = input(false);
  /** The close button was pressed. The owner decides, the header closes nothing by itself. */
  readonly closeRequest = output();

  protected readonly closeIcon = close;
}
