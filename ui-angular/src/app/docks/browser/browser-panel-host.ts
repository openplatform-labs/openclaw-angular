import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from "@angular/core";
import { SidebarPanelHostDirective } from "../../chat/side-panel/region/panel-host";
import {
  BROWSER_PANEL,
  type BrowserPanelElement,
  type BrowserPanelInputs,
  createBrowserPanel,
} from "./browser-panel";
import { BrowserPanelView } from "./browser-panel-view";

/** The inputs of BrowserPanelHost, for the code that loads it. */
export type BrowserPanelComponentInputs = {
  readonly inputs: BrowserPanelInputs;
  readonly mounted?: (element: BrowserPanelElement) => () => void;
};

/**
 * The browser panel, as a dock of the shell, or embedded in a chat pane, a board or a window:
 *
 *     <openclaw-browser-panel [inputs]="inputs" [mounted]="mounted" />
 *
 * `inputs` can be an object with getters that read signals. The element has the members of
 * BrowserPanelElement, through which the shell and the chat pane use it. Its code is large, so load
 * it with `app-shell-browser`, `provideChatBrowserPanel()` or a page of its own.
 */
@Component({
  selector: "openclaw-browser-panel",
  imports: [BrowserPanelView],
  template: `
    @if (panel.shown()) {
      <app-browser-panel-view />
    }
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
  providers: [{ provide: BROWSER_PANEL, useFactory: () => inject(BrowserPanelHost).panel }],
  hostDirectives: [SidebarPanelHostDirective],
  host: {
    // What is typed into a page must not go to the message box.
    "data-chat-autotype-exempt": "",
    "[attr.embedded]": "panel.element.embedded ? '' : null",
    "[attr.data-sidebar-panel-host]": "panel.element.embedded ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserPanelHost {
  readonly inputs = input<BrowserPanelInputs>({});
  readonly mounted = input<BrowserPanelComponentInputs["mounted"]>();

  readonly panel = createBrowserPanel({
    element: inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    inputs: () => this.inputs(),
    mounted: (element) => this.mounted()?.(element),
  });
}
