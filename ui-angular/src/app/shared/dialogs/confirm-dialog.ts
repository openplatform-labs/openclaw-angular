import { NgComponentOutlet, NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
  type Signal,
} from "@angular/core";
import type { ConfirmDialogRef } from "../../core/dialogs/dialog-ref";
import { CdsButton } from "../carbon/elements/button";
import { createMediaQuery } from "../content/platform";
import { Checkbox } from "../ui/checkbox";
import { DialogHeader } from "./dialog-header";
import { ModalActions } from "./modal-actions";
import { ModalDialog } from "./modal-dialog";

/** A question with a confirming button and, for DialogService.choice(), an alternative. */
@Component({
  selector: "openclaw-confirm-dialog",
  imports: [
    CdsButton,
    Checkbox,
    DialogHeader,
    ModalActions,
    ModalDialog,
    NgComponentOutlet,
    NgTemplateOutlet,
  ],
  template: `
    @let ref = dialog();
    <openclaw-modal-dialog
      [class.confirm-dialog--compact]="ref.compact"
      [label]="ref.title"
      [description]="ref.message"
      [returnFocusTarget]="ref.returnFocusOverride"
      [returnFocusFallback]="ref.returnFocus"
      (modalCancel)="ref.cancel() || $event.preventDefault()"
    >
      <div class="oc-dialog confirm-dialog">
        <openclaw-dialog-header
          [title]="ref.title"
          [description]="ref.message"
          [closable]="!ref.compact"
          (closeRequest)="ref.cancel()"
        />
        @if (ref.details || ref.requiredAcknowledgement || ref.skipLabel) {
          <div class="oc-dialog__body">
            @if (detailsTemplate(); as template) {
              <ng-container [ngTemplateOutlet]="template" />
            } @else if (detailsView(); as view) {
              <ng-container
                [ngComponentOutlet]="view.component"
                [ngComponentOutletInputs]="view.inputs"
              />
            } @else if (ref.details) {
              <div class="confirm-dialog__details">{{ ref.details }}</div>
            }
            @if (ref.requiredAcknowledgement; as label) {
              <app-checkbox
                [label]="label"
                [checked]="ref.acknowledged()"
                (checkedChange)="ref.setAcknowledged($event)"
              />
            } @else if (ref.skipLabel; as label) {
              <app-checkbox
                [label]="label()"
                [checked]="ref.skipRequested()"
                (checkedChange)="ref.setSkipRequested($event)"
              />
            }
          </div>
        }
        <openclaw-modal-actions
          #actions
          class="oc-dialog__footer"
          [class.confirm-dialog__actions--stacked]="stacked()"
        >
          @for (part of parts(); track part) {
            @if (part === "cancel") {
              <cds-button
                data-modal-primary-focus
                kind="secondary"
                [size]="ref.compact ? 'sm' : 'md'"
                (click)="ref.cancel()"
                >{{ ref.cancelLabel() }}</cds-button
              >
            } @else {
              <div class="confirm-dialog__choices">
                @if (ref.alternativeLabel; as label) {
                  <cds-button
                    kind="tertiary"
                    [size]="ref.compact ? 'sm' : 'md'"
                    [disabled]="!ref.canConfirm()"
                    (click)="ref.chooseAlternative()"
                    >{{ label }}</cds-button
                  >
                }
                <cds-button
                  [kind]="ref.danger ? 'danger' : 'primary'"
                  [size]="ref.compact ? 'sm' : 'md'"
                  [disabled]="!ref.canConfirm()"
                  (click)="ref.confirm()"
                  >{{ ref.confirmLabel }}</cds-button
                >
              </div>
            }
          }
        </openclaw-modal-actions>
      </div>
    </openclaw-modal-dialog>
  `,
  styleUrl: "./confirm-dialog.css",
  // The compact variant styles the shell, which belongs to another component.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialog {
  readonly dialog = input.required<ConfirmDialogRef>();

  protected readonly detailsTemplate = computed(() => {
    const { details } = this.dialog();
    return details instanceof TemplateRef ? details : null;
  });
  protected readonly detailsView = computed(() => {
    const { details } = this.dialog();
    return typeof details === "object" && "component" in details ? details : null;
  });
  private readonly injector = inject(Injector);
  private readonly narrow = computed<Signal<boolean> | null>(() =>
    this.dialog().groupChoicesOnMobile
      ? untracked(() => createMediaQuery("(max-width: 640px)", false, { injector: this.injector }))
      : null,
  );
  protected readonly stacked = computed(() => this.narrow()?.() ?? false);
  /** In the document as on the screen, so that Tab follows what is visible. */
  protected readonly parts = computed(() =>
    this.stacked() ? (["choices", "cancel"] as const) : (["cancel", "choices"] as const),
  );
  private readonly actions = viewChild("actions", { read: ElementRef<HTMLElement> });

  constructor() {
    // A button that moves in the document loses focus. This effect runs before the move.
    effect(() => {
      this.stacked();
      const actions: HTMLElement | undefined = untracked(this.actions)?.nativeElement;
      const focused = actions?.ownerDocument.activeElement;
      if (!actions || !(focused instanceof HTMLElement) || !actions.contains(focused)) {
        return;
      }
      const restore = () => {
        const { activeElement, body } = focused.ownerDocument;
        if (focused.isConnected && (!activeElement || activeElement === body)) {
          focused.focus({ preventScroll: true });
        }
      };
      afterNextRender(restore, { injector: this.injector });
    });
  }
}
