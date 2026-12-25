import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  linkedSignal,
  TemplateRef,
  viewChild,
} from "@angular/core";
import { DIALOG_REF, type CustomDialogRef } from "../../core/dialogs/dialog-ref";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsInlineLoading } from "../carbon/elements/inline-loading";
import { ModalDialog } from "./modal-dialog";

/** Below this, a loading indicator would only flash. */
const LOADING_DELAY_MS = 300;

/**
 * The shell around content that another unit supplies. A component gets its CustomDialogRef with
 * inject(DIALOG_REF) and the shell with inject(ModalDialog), for example to set its width. A
 * template gets the ref as its implicit context.
 */
@Component({
  selector: "openclaw-custom-dialog",
  imports: [CdsInlineLoading, ModalDialog, NgComponentOutlet, NgTemplateOutlet, TranslatePipe],
  template: `
    @let ref = dialog();
    <openclaw-modal-dialog
      [open]="shown()"
      [label]="ref.label"
      [description]="ref.description"
      [returnFocusTarget]="ref.returnFocusOverride"
      [returnFocusFallback]="ref.returnFocus"
      (modalCancel)="ref.cancel() || $event.preventDefault()"
    >
      @if (component(); as component) {
        <ng-container [ngComponentOutlet]="component" />
      } @else if (template(); as template) {
        <ng-container
          [ngTemplateOutlet]="template"
          [ngTemplateOutletContext]="{ $implicit: ref }"
          [ngTemplateOutletInjector]="injector"
        />
      } @else {
        <div class="oc-dialog__body" role="status">
          <cds-inline-loading>{{ "common.loading" | t }}</cds-inline-loading>
        </div>
      }
    </openclaw-modal-dialog>
  `,
  providers: [{ provide: DIALOG_REF, useFactory: () => inject(CustomDialog).dialog() }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomDialog {
  readonly dialog = input.required<CustomDialogRef<unknown>>();

  protected readonly injector = inject(Injector);
  protected readonly component = computed(() => {
    const content = this.dialog().content();
    return content instanceof TemplateRef ? null : content;
  });
  protected readonly template = computed(() => {
    const content = this.dialog().content();
    return content instanceof TemplateRef ? content : null;
  });
  private readonly slow = linkedSignal({ source: this.dialog, computation: () => false });
  protected readonly shown = computed(() => this.dialog().content() !== null || this.slow());
  private readonly modal = viewChild.required(ModalDialog);

  constructor() {
    afterRenderEffect((onCleanup) => {
      if (this.dialog().content() !== null) {
        this.modal().focusContent();
        return;
      }
      const timer = setTimeout(() => this.slow.set(true), LOADING_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
