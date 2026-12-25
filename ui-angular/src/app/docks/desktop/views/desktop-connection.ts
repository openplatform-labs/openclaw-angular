import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { TerminalRef } from "../../terminal/terminal-ref.directive";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import { DesktopRail } from "./desktop-rail";
import { DesktopStatusSurface } from "./desktop-status-surface";
import { DesktopToolbar } from "./desktop-toolbar";
import { DesktopViewerHint } from "./desktop-viewer-hint";
import { retainContentFocus } from "./retain-content-focus";

/**
 * The screen with its bar. While someone only watches, a click anywhere on the screen takes
 * control. The element of the screen stays from connecting on until the connection ends.
 */
@Component({
  selector: "app-desktop-connection",
  imports: [
    DesktopRail,
    DesktopStatusSurface,
    DesktopToolbar,
    DesktopViewerHint,
    IconDirective,
    PanelLoadingSkeleton,
    TerminalRef,
    TranslatePipe,
  ],
  template: `
    @let view = panel.view();
    @let desktop = shown.desktop();
    @if (shown.platform()) {
      <app-desktop-rail />
    } @else {
      <app-desktop-toolbar />
    }
    @if (desktop && !shown.fullscreen() && view.content.takeoverText; as text) {
      <div class="desktop-takeover" role="status">{{ text }}</div>
    }
    <div #stage class="desktop-stage">
      <div class="desktop-surface" [terminalRef]="view.surfaceRef"></div>
      @if (!view.controlling) {
        @let label = "desktop.takeControl" | t;
        <button
          class="desktop-stage__take-control"
          type="button"
          [attr.title]="desktop ? null : label"
          [attr.aria-label]="label"
          [disabled]="!shown.connected()"
          (click)="takeControl($event)"
        ></button>
      }
      @if (desktop) {
        <span
          [appDesktopViewerHint]="stage"
          [active]="shown.connected() && !view.controlling"
          [fullscreen]="shown.fullscreen()"
        ></span>
      }
      @if (!shown.connected()) {
        @if (!desktop) {
          <app-panel-loading-skeleton
            overlay
            variant="desktop"
            [label]="'desktop.connecting' | t"
          />
        } @else if (shown.controlTransition()) {
          <div class="desktop-control-transition" role="status">
            <svg [appIcon]="loader"></svg>
            <span>{{ shown.pendingKey() | t }}</span>
          </div>
        } @else {
          <app-desktop-status-surface overlay pending [heading]="shown.pendingKey() | t" />
        }
      }
    </div>
  `,
  styleUrl: "../styles/desktop-stage.css",
  // The client of the desktop puts the picture into the stage.
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopConnection {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly loader = DESKTOP_ICONS.loader;

  protected takeControl(event: Event): void {
    retainContentFocus(event);
    this.panel.view().onTakeControl();
  }
}
