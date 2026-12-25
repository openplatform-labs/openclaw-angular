import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { MODAL_DIALOG_TAG, ModalDialogElement } from "./modal-dialog.element";
import { createModalPolicy, type ModalPolicy } from "./modal-policy";

/**
 * Every modal of the app. The caller styles and fills it:
 *
 *     <openclaw-modal-dialog [label]="title" (modalCancel)="close()">
 *       <div class="oc-dialog">
 *         <openclaw-dialog-header [title]="title" (closeRequest)="close()" />
 *         <div class="oc-dialog__body">...</div>
 *         <openclaw-modal-actions class="oc-dialog__footer">...</openclaw-modal-actions>
 *       </div>
 *     </openclaw-modal-dialog>
 *
 * Host classes: fullscreen, viewport-edge-to-edge, mobile-edge-to-edge, palette, drawer and
 * drawer--floating. The element also dispatches modal-cancel, overlay-show, overlay-after-show,
 * overlay-hide and overlay-after-hide, which bubble.
 */
@Component({
  selector: "openclaw-modal-dialog",
  template: `
    <dialog
      #dialog
      class="oc-modal-dialog"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="label() || null"
      [attr.aria-description]="description() || null"
    >
      <span class="oc-modal-dialog__focus-guard" data-modal-focus-edge="start" tabindex="0"></span>
      <div class="oc-modal-dialog__body"><ng-content /></div>
      <div #overlays class="oc-modal-dialog__overlay-content"></div>
      <span class="oc-modal-dialog__focus-guard" data-modal-focus-edge="end" tabindex="0"></span>
    </dialog>
  `,
  styleUrls: ["./modal-dialog.css", "./modal-variants.css", "./dialog-layout.css"],
  // The classes also style what callers project, and html and body while a dialog is open.
  encapsulation: ViewEncapsulation.None,
  host: {
    "[style.--openclaw-modal-width]": "width()",
    "(modal-cancel)": "reportCancel($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModalDialog {
  readonly open = model(true);
  readonly label = input.required<string>();
  readonly description = input("");
  /** A CSS length. Content that is opened by DialogService sets it with inject(ModalDialog). */
  readonly width = model<string | null>(null);
  /** By default the element with data-modal-primary-focus, or else the dialog itself. */
  readonly initialFocus = input<HTMLElement | (() => HTMLElement | null) | null>(null);
  /** By default the element that had focus on opening. Null leaves focus alone on closing. */
  readonly returnFocusTarget = input<HTMLElement | null | undefined>(undefined);
  /** Gets focus on closing when nothing had focus on opening. */
  readonly returnFocusFallback = input<HTMLElement | null>(null);
  /** Keeps a native browser view visible behind the backdrop. */
  readonly nativeBrowserBackdrop = input(false, { transform: booleanAttribute });
  /** Escape, Back or a click beside the dialog. event.preventDefault() keeps it open. */
  readonly modalCancel = output<Event>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>("dialog");
  private readonly overlays = viewChild.required<ElementRef<HTMLElement>>("overlays");
  private policy: ModalPolicy | undefined;

  constructor() {
    const { element } = this;
    if (!(element instanceof ModalDialogElement)) {
      throw new Error(`The modal dialog needs the element "${MODAL_DIALOG_TAG}".`);
    }
    element.controller = {
      connect: () => untracked(() => this.policy?.connect(this.open())),
      disconnect: () => untracked(() => this.policy?.disconnect()),
      isOpen: () => untracked(this.open),
      setOpen: (open) => untracked(() => this.setOpen(open)),
      setReturnFocusTarget: (target) => this.policy?.setReturnFocusTarget(target),
      overlayContainer: () => untracked(this.overlays).nativeElement,
    };
    // After rendering, so that the content exists when it gets focus.
    afterRenderEffect(() => {
      const target = this.returnFocusTarget();
      const open = this.open();
      untracked(() => {
        const policy = (this.policy ??= this.createPolicy());
        if (target !== undefined) {
          policy.setReturnFocusTarget(target);
        }
        policy.request(open);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      element.controller = undefined;
      untracked(() => this.policy?.dispose());
    });
  }

  /** Call it after content arrived in the open dialog. Focus stays where the person put it. */
  focusContent(): void {
    this.policy?.focusContent();
  }

  /** No expression in the host binding: Angular prevents an event whose listener returns false. */
  protected reportCancel(event: Event): void {
    if (event.target === this.element) {
      this.modalCancel.emit(event);
    }
  }

  private setOpen(open: boolean): void {
    if (this.policy && this.element.isConnected) {
      this.policy.request(open);
    } else {
      this.open.set(open);
    }
  }

  private createPolicy(): ModalPolicy {
    const { element } = this;
    return createModalPolicy({
      host: element,
      dialog: untracked(this.dialog).nativeElement,
      initialFocus: () => {
        const target = untracked(this.initialFocus);
        return (
          (typeof target === "function" ? target() : target) ??
          element.querySelector<HTMLElement>("[data-modal-primary-focus]")
        );
      },
      returnFocusFallback: () => untracked(this.returnFocusFallback),
      nativeBrowserBackdrop: () => untracked(this.nativeBrowserBackdrop),
      openChanged: (open) => untracked(() => this.open.set(open)),
    });
  }
}
