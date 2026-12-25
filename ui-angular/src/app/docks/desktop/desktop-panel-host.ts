import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { DesktopClient } from "@ui/components/desktop/desktop-client.ts";
import type { DesktopPanelInputs } from "@ui/components/desktop/desktop-panel-inputs.ts";
import { registerDesktopEnglish } from "@ui/i18n/locales/en-desktop.ts";
import { registerSystemsEnglish } from "@ui/i18n/locales/en-systems.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../../shared/carbon/carbon-element";
import { DockPanel } from "../../shared/panel/dock";
import { PanelHeader } from "../../shared/panel/panel-header";
import { IconButton } from "../../shared/ui/icon-button";
import { TerminalRef } from "../terminal/terminal-ref.directive";
import { DESKTOP_ICONS } from "./desktop-icons";
import { type DesktopPanelElement, DesktopPanelModel } from "./desktop-panel";
import { DesktopPresentation } from "./desktop-presentation";
import { DesktopContent } from "./views/desktop-content";
import { DesktopFullscreenButton } from "./views/desktop-fullscreen-button";

registerEnglishCatalog(registerDesktopEnglish);
registerEnglishCatalog(registerSystemsEnglish);

/**
 * The remote desktop: a dock of the shell, embedded in a chat pane or on the Systems page, or a
 * window of its own:
 *
 *     <openclaw-desktop-panel embedded [client]="client()" [available]="true" [presented]="true" />
 *
 * The element has the members of DesktopPanelElement, through which the shell and the pages use it.
 * Its code is large, so load it with `app-shell-desktop`, `provideChatDesktopPanel()` or a page.
 */
@Component({
  selector: "openclaw-desktop-panel",
  imports: [
    DesktopContent,
    DesktopFullscreenButton,
    DockPanel,
    IconButton,
    PanelHeader,
    TerminalRef,
    TranslatePipe,
  ],
  template: `
    @if (panel.shown()) {
      @let view = panel.view();
      @if (view.documentMode) {
        <section class="desktop-document" [attr.aria-label]="'desktop.title' | t">
          <app-desktop-content />
        </section>
      } @else {
        @let dock = panel.dock();
        @let fullscreen = shown.fullscreen();
        <app-dock-panel
          [class]="'bp bp--' + (view.embedded ? 'embedded' : dock.placement)"
          [class.desktop-presentation--desktop]="shown.desktop()"
          [class.desktop-presentation--mobile]="shown.mobile()"
          [class.desktop-presentation--fullscreen]="shown.desktop() && fullscreen"
          [terminalRef]="view.fullscreenMode.sectionRef"
          [dock]="dock"
          [embedded]="view.embedded"
          [outerDocks]="outerDocks"
          [label]="'desktop.title' | t"
          [resizeLabel]="fullscreen ? '' : ('desktop.resize' | t)"
        >
          @if (!view.embedded) {
            <app-panel-header class="bp-header" [heading]="'desktop.title' | t">
              <ng-container ngProjectAs="[data-panel-action]">
                <button
                  appIconButton
                  [size]="28"
                  [pressed]="dock.placement === 'bottom'"
                  [label]="'desktop.dockBottom' | t"
                  [icon]="icons.dockBottom"
                  (click)="panel.setDock('bottom')"
                ></button>
                <button
                  appIconButton
                  [size]="28"
                  [pressed]="dock.placement === 'right'"
                  [label]="'desktop.dockRight' | t"
                  [icon]="icons.dockRight"
                  (click)="panel.setDock('right')"
                ></button>
                <button
                  appIconButton
                  class="bp-open-window"
                  [size]="28"
                  [label]="'desktop.openWindow' | t"
                  [tooltip]="'desktop.openWindowTooltip' | t"
                  [icon]="icons.externalLink"
                  (click)="panel.openWindow()"
                ></button>
                <app-desktop-fullscreen-button [controller]="view.fullscreenMode" />
                <button
                  appIconButton
                  [size]="28"
                  [label]="'desktop.hide' | t"
                  [tooltip]="false"
                  [icon]="icons.close"
                  (click)="panel.view().onClose()"
                ></button>
              </ng-container>
            </app-panel-header>
          }
          <app-desktop-content />
        </app-dock-panel>
      }
    }
  `,
  styleUrl: "./styles/desktop-panel.css",
  // The size of a dock and of a window depends on the elements around the content.
  encapsulation: ViewEncapsulation.None,
  providers: [
    { provide: DesktopPanelModel, useFactory: () => inject(DesktopPanelHost).panel },
    { provide: DesktopPresentation, useFactory: () => inject(DesktopPanelHost).shown },
  ],
  host: {
    "[attr.embedded]": "embedded() ? '' : null",
    "[attr.documentmode]": "documentMode() ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopPanelHost {
  readonly client = input<DesktopPanelInputs["client"]>(null);
  readonly sessions = input<DesktopPanelInputs["sessions"]>(undefined);
  readonly available = input(false, { transform: flag });
  /** The page has a panel of its own, which then does what the shortcut asks for. */
  readonly suppressed = input(false, { transform: flag });
  /** Fills the window, with controls for a thumb. */
  readonly documentMode = input(false, { transform: flag });
  /** The bar of a chat pane, on a wide screen or a phone. */
  readonly presentation = input<DesktopPanelInputs["presentation"]>(null);
  readonly requestedSource = input<DesktopPanelInputs["requestedSource"]>(null);
  /** Shows the machine of this session. */
  readonly sessionKey = input<string | null>(null);
  /** Takes control at once. */
  readonly documentControl = input(false, { transform: flag });
  readonly basePath = input("");
  /** The machines of a page that has them already. */
  readonly suppliedEnvironments = input<DesktopPanelInputs["suppliedEnvironments"]>(null);
  readonly workspaceControls = input(false, { transform: flag });
  /** Fills its place, without a header. */
  readonly embedded = input(false, { transform: flag });
  /** An embedded panel connects while it is seen. */
  readonly presented = input(false, { transform: flag });
  readonly refreshOnPresentation = input(true, { transform: flag });
  readonly runtimeConfig = input<DesktopPanelInputs["runtimeConfig"]>(null);
  readonly onDocumentClose = input<DesktopPanelInputs["onDocumentClose"]>(null);
  readonly onFocusTargetChange = input<DesktopPanelInputs["onFocusTargetChange"]>(null);
  readonly desktopClientFactory = input<DesktopPanelInputs["desktopClientFactory"]>(
    () => new DesktopClient(),
  );
  /** Runs once the panel takes requests to open. What it returns runs when the panel goes away. */
  readonly mounted = input<(element: DesktopPanelElement) => (() => void) | void>();

  readonly panel = new DesktopPanelModel(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    {
      client: this.client,
      sessions: this.sessions,
      available: this.available,
      suppressed: this.suppressed,
      documentMode: this.documentMode,
      presentation: this.presentation,
      requestedSource: this.requestedSource,
      sessionKey: this.sessionKey,
      documentControl: this.documentControl,
      basePath: this.basePath,
      suppliedEnvironments: this.suppliedEnvironments,
      workspaceControls: this.workspaceControls,
      embedded: this.embedded,
      presented: this.presented,
      refreshOnPresentation: this.refreshOnPresentation,
      runtimeConfig: this.runtimeConfig,
      onDocumentClose: this.onDocumentClose,
      onFocusTargetChange: this.onFocusTargetChange,
      desktopClientFactory: this.desktopClientFactory,
    },
    (element) => this.mounted()?.(element),
  );
  readonly shown = new DesktopPresentation(this.panel);

  protected readonly icons = DESKTOP_ICONS;
  /** The terminal and the browser lie between this dock and the edge of the window. */
  protected readonly outerDocks = ["terminal", "browser"];

  handleToggleRequest(event: Event): void {
    this.panel.handleToggleRequest(event);
  }
}
