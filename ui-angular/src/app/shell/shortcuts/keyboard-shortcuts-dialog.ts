import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  model,
  untracked,
} from "@angular/core";
import { openShellNewSession, type ShellNewSessionHost } from "@ui/app/app-shell-new-session.ts";
import type { ChatSendShortcut } from "@ui/app/settings.ts";
import { registerCommandPaletteEnglish } from "@ui/i18n/locales/en-command-palette.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
  resolveNewSessionShortcut,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { DialogHeader } from "../../shared/dialogs/dialog-header";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { ShortcutKeys } from "../../shared/ui/kbd";
import {
  KEYBOARD_SHORTCUTS_DIALOG_TAG,
  KeyboardShortcutsDialogElement,
} from "./keyboard-shortcuts-dialog.element";
import { resolveShortcutSections } from "./shortcut-sections";

registerCommandPaletteEnglish();

/**
 * The list of all keyboard shortcuts. The shell loads it when somebody asks for it, registers its
 * element as `keyboardShortcuts` and opens it with `toggle()`.
 */
@Component({
  selector: "openclaw-keyboard-shortcuts-dialog",
  imports: [DialogHeader, ModalDialog, ShortcutKeys, TranslatePipe],
  templateUrl: "./keyboard-shortcuts-dialog.html",
  styleUrl: "./keyboard-shortcuts-dialog.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KeyboardShortcutsDialog {
  readonly sendShortcut = input<ChatSendShortcut>("enter");
  /** Opens a new session with its shortcut, which works while this dialog is open. */
  readonly newSessionHost = input<ShellNewSessionHost>();
  readonly isOpen = model(false);

  /** Resolved on every opening, because the platform is no signal. */
  protected readonly sections = computed(() =>
    this.isOpen() ? resolveShortcutSections(this.sendShortcut()) : [],
  );
  private readonly injector = inject(Injector);

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!(element instanceof KeyboardShortcutsDialogElement)) {
      throw new Error(
        `The list of shortcuts needs the element "${KEYBOARD_SHORTCUTS_DIALOG_TAG}".`,
      );
    }
    element.controller = {
      isOpen: () => untracked(this.isOpen),
      setOpen: (open) => this.isOpen.set(open),
    };
    inject(DestroyRef).onDestroy(() => (element.controller = undefined));
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.isOpen.set(false);
  }

  protected handleKeydown(event: KeyboardEvent): void {
    const modal = event.currentTarget;
    const layers = document.openClawModalLayers;
    if (
      event.defaultPrevented ||
      event.repeat ||
      !this.isOpen() ||
      !(modal instanceof HTMLElement) ||
      layers?.size !== 1 ||
      !layers.has(modal)
    ) {
      return;
    }
    const host = this.newSessionHost();
    const newSession = matchesShortcutCombo(resolveNewSessionShortcut(), event) && canStart(host);
    if (!newSession && !matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.keyboardShortcuts, event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.isOpen.set(false);
    if (newSession && host) {
      this.startWhenClosed(host);
    }
  }

  /** The shell starts nothing while a dialog is open, so this one has to be gone first. */
  private startWhenClosed(host: ShellNewSessionHost): void {
    const { context } = host;
    afterNextRender(
      () => {
        if (!untracked(this.isOpen) && host.isConnected && host.context === context) {
          openShellNewSession(host, "shortcut");
        }
      },
      { injector: this.injector },
    );
  }
}

function canStart(host: ShellNewSessionHost | undefined): boolean {
  return (
    host !== undefined &&
    !host.onboardingMode &&
    readSessionMethodAccess(host.context?.gateway.snapshot, {
      method: "sessions.create",
      params: {},
      sessionScope: true,
    }).allowed
  );
}
