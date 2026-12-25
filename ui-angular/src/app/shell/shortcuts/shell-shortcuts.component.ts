import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from "@angular/core";
import { createPanelViews } from "../frame/panel-views";
import { ShellFrame } from "../frame/shell-frame";
import { KeyboardShortcutsDialog } from "./keyboard-shortcuts-dialog";
import { KeyboardShortcutsDialogElement } from "./keyboard-shortcuts-dialog.element";

/** The list of shortcuts, as the shell opens it. Load it with createShellPart(). */
@Component({
  selector: "app-shell-shortcuts",
  imports: [KeyboardShortcutsDialog],
  template: `
    @if (shortcuts(); as shortcuts) {
      <openclaw-keyboard-shortcuts-dialog
        #dialog
        [sendShortcut]="shortcuts.sendShortcut"
        [newSessionHost]="frame"
      />
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellShortcuts {
  protected readonly frame = inject(ShellFrame);
  protected readonly shortcuts = createPanelViews(this.frame).shortcuts;
  private readonly dialog = viewChild("dialog", { read: ElementRef<HTMLElement> });

  constructor() {
    effect((onCleanup) => {
      const element = this.dialog()?.nativeElement;
      if (element instanceof KeyboardShortcutsDialogElement) {
        onCleanup(untracked(() => this.frame.mountElement("keyboardShortcuts", element)));
      }
    });
  }
}
