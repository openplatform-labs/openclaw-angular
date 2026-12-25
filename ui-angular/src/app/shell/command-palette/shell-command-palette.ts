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
import { CommandPalette } from "./command-palette";
import { CommandPaletteElement } from "./command-palette.element";

type Properties = {
  readonly [Key in "onNavigate" | "onSelectSession" | "onSlashCommand"]: NonNullable<
    ReturnType<CommandPalette[Key]>
  >;
};

/** The palette with the actions of the shell. ShellPalette loads it. */
@Component({
  selector: "app-shell-command-palette",
  imports: [CommandPalette],
  template: `
    <openclaw-command-palette
      #palette
      [desktopAvailable]="panels().desktopAvailable"
      [custodianAvailable]="panels().custodianAvailable"
      [onNavigate]="actions.onNavigate"
      [onSelectSession]="actions.onSelectSession"
      [onSlashCommand]="actions.onSlashCommand"
    />
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellCommandPalette {
  private readonly frame = inject(ShellFrame);
  protected readonly panels = createPanelViews(this.frame).palette;
  private readonly palette = viewChild.required("palette", { read: ElementRef<HTMLElement> });

  protected readonly actions: Properties = {
    onNavigate: (routeId, options) => this.frame.shellNavigation.navigate(routeId, options),
    onSelectSession: (sessionKey) => this.frame.shellNavigation.selectChatSession(sessionKey),
    onSlashCommand: (command) => this.frame.handleCommandPaletteSlashCommand(command),
  };

  constructor() {
    effect((onCleanup) => {
      const element = this.palette().nativeElement;
      if (element instanceof CommandPaletteElement) {
        onCleanup(untracked(() => this.frame.mountElement("commandPalette", element)));
      }
    });
  }
}
