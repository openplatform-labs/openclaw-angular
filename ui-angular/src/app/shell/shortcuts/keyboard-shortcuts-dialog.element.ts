import type { KeyboardShortcutsDialogElement as Contract } from "@ui/lib/keyboard-shortcut-contract.ts";

export const KEYBOARD_SHORTCUTS_DIALOG_TAG = "openclaw-keyboard-shortcuts-dialog";

/** The element behind KeyboardShortcutsDialog: ui/src finds it by its tag, and toggles it. */
export class KeyboardShortcutsDialogElement extends HTMLElement implements Contract {
  controller: { isOpen(): boolean; setOpen(open: boolean): void } | undefined;

  get isOpen(): boolean {
    return this.controller?.isOpen() ?? false;
  }

  set isOpen(open: boolean) {
    this.controller?.setOpen(open);
  }

  readonly toggle = (): void => {
    this.isOpen = !this.isOpen;
  };
}

if (!customElements.get(KEYBOARD_SHORTCUTS_DIALOG_TAG)) {
  customElements.define(KEYBOARD_SHORTCUTS_DIALOG_TAG, KeyboardShortcutsDialogElement);
}
