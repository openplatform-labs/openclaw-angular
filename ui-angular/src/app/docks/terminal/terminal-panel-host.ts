import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SidebarPanelHostDirective } from "../../chat/side-panel/region/panel-host";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import type { TerminalPanelComponentInputs } from "./registration";
import { createTerminalPanel, type TerminalPanelInputs } from "./terminal-panel";
import { TerminalPanelView } from "./terminal-panel-view";
import { createTerminalPresentation } from "./terminal-presentation";
import { TerminalRef } from "./terminal-ref.directive";

/**
 * The terminal panel, as a dock of the shell, embedded in a chat pane or a page, or as a window:
 *
 *     <openclaw-terminal-panel [inputs]="inputs" [mounted]="mounted" />
 *
 * `inputs` can be an object with getters that read signals. The element has the members of
 * TerminalPanelElement, through which the shell and the chat pane use it. Its code is large, so
 * load it with `app-shell-terminal`, `provideChatTerminalPanel()` or a page of its own.
 */
@Component({
  selector: "openclaw-terminal-panel",
  imports: [IconButton, TerminalPanelView, TerminalRef, TranslatePipe],
  template: `
    @let state = view();
    <span style="display: contents" [terminalRef]="adoptHostedActions">
      @if (state.mobile) {
        <button
          appIconButton
          [icon]="dockBottomIcon"
          [size]="28"
          [label]="'terminal.dockBottom' | t"
          [disabled]="state.dockDisabled"
          (click)="view().onDock('bottom')"
        ></button>
      }
    </span>
    <app-terminal-panel-view [view]="state" [presentation]="shown" />
  `,
  styles: `
    :host([embedded]) {
      display: flex;
      flex: 1 1 0;
      width: 100%;
      min-width: 0;
      min-height: 0;
    }

    :host([hidden]) {
      display: none;
    }
  `,
  hostDirectives: [SidebarPanelHostDirective],
  host: {
    "[attr.embedded]": "inputs().embedded ? '' : null",
    "[attr.fullscreen]": "inputs().fullscreen ? '' : null",
    "[attr.data-sidebar-panel-host]": "inputs().embedded && !inputs().page ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalPanelHost {
  readonly inputs = input<TerminalPanelInputs>({});
  readonly mounted = input<TerminalPanelComponentInputs["mounted"]>();

  readonly panel = createTerminalPanel({
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    inputs: () => this.inputs(),
    mounted: (element) => this.mounted()?.(element),
  });
  protected readonly view = this.panel.view;
  protected readonly shown = createTerminalPresentation(this.panel);
  protected readonly dockBottomIcon = iconFor("panelBottomOpen");

  /** The header of the chat panel shows them, not this element. */
  protected readonly adoptHostedActions = (actions: HTMLElement | undefined): void => {
    actions?.remove();
    this.panel.setHostedActions(actions);
  };
}
