import { ChangeDetectionStrategy, Component, computed, inject, type Type } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { ShellFrame } from "../frame/shell-frame";
import { createShellPart } from "../frame/shell-part";
import { ShellPartView } from "../frame/shell-part-view.component";
import { CommandPaletteLoading } from "./command-palette-loading";

/**
 * The command palette of the shell, which loads when it is first opened. Until then a field takes
 * what is typed and hands it over. In the template of the shell, beside the other dialogs:
 *
 *     <app-shell-palette />
 */
@Component({
  selector: "app-shell-palette",
  imports: [CommandPaletteLoading, ShellPartView, TranslatePipe],
  template: `
    <app-shell-part-view [part]="part" [label]="'palette.placeholder' | t" />
    @defer (when loading.active(); prefetch on idle) {
      @if (waiting()) {
        <app-command-palette-loading [state]="loading" (dismiss)="frame.closePendingPalette()" />
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellPalette {
  protected readonly frame = inject(ShellFrame);
  protected readonly loading = this.frame.commandPaletteLoading;
  protected readonly part = createShellPart<Type<unknown>>({
    frame: this.frame,
    component: "palette",
    load: async () => (await import("./shell-command-palette")).ShellCommandPalette,
    // CommandPaletteLoading is the notice.
    showLoading: false,
  });
  /** With an error, the dialog that offers another try takes its place. */
  protected readonly waiting = computed(
    () => this.loading.active() && this.part.view()?.status !== "error",
  );
}
