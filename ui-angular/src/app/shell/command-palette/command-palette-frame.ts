import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerCommandPaletteEnglish } from "@ui/i18n/locales/en-command-palette.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ModalDialog } from "../../shared/dialogs/modal-dialog";
import { COMMAND_PALETTE_INPUT_ID } from "./command-palette-input";

registerCommandPaletteEnglish();

/** The dialog of the palette, for the palette itself and for what stands in while it loads. */
@Component({
  selector: "app-command-palette-frame",
  imports: [ModalDialog, TranslatePipe],
  template: `
    <openclaw-modal-dialog
      class="cmd-palette-overlay palette"
      width="min(740px, calc(100vw - 32px))"
      nativeBrowserBackdrop
      [label]="'palette.placeholder' | t"
      [initialFocus]="field"
      (modalCancel)="modalCancel.emit($event)"
    >
      <div #stack class="cmd-palette-stack"><ng-content /></div>
    </openclaw-modal-dialog>
  `,
  styleUrl: "./styles/command-palette-frame.css",
  // The classes are on what the palette and its stand-in project.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteFrame {
  /** Escape, Back or a click beside the palette. event.preventDefault() keeps it open. */
  readonly modalCancel = output<Event>();

  /** What the bar and the panel are in. Its height changes with the mode. */
  readonly stack = viewChild.required<ElementRef<HTMLElement>>("stack");

  protected readonly field = (): HTMLElement | null =>
    this.stack().nativeElement.querySelector<HTMLElement>(`#${COMMAND_PALETTE_INPUT_ID}`);
}
