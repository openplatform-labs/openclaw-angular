export const MODAL_DIALOG_TAG = "openclaw-modal-dialog";

export type ModalDialogController = {
  connect(): void;
  disconnect(): void;
  isOpen(): boolean;
  setOpen(open: boolean): void;
  setReturnFocusTarget(target: HTMLElement | null): void;
  overlayContainer(): HTMLElement;
};

/**
 * The element behind ModalDialog. Code in ui/src finds a dialog by its tag name and calls these
 * methods. A dialog leaves the top layer when it moves in the document, so the element reports
 * that, which a component cannot see.
 */
export class ModalDialogElement extends HTMLElement {
  controller: ModalDialogController | undefined;

  get open(): boolean {
    return this.controller?.isOpen() ?? false;
  }

  set open(open: boolean) {
    this.controller?.setOpen(open);
  }

  show(): void {
    this.open = true;
  }

  hide(): void {
    this.open = false;
  }

  setReturnFocusTarget(target: HTMLElement | null): void {
    this.controller?.setReturnFocusTarget(target);
  }

  /** Menus and toasts go here while the dialog is open, because it makes the page inert. */
  getOverlayContainer(): HTMLElement | null {
    return this.controller?.overlayContainer() ?? null;
  }

  connectedCallback(): void {
    this.controller?.connect();
  }

  disconnectedCallback(): void {
    this.controller?.disconnect();
  }
}

if (!customElements.get(MODAL_DIALOG_TAG)) {
  customElements.define(MODAL_DIALOG_TAG, ModalDialogElement);
}
