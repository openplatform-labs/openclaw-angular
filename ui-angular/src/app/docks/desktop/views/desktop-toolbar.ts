import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import { DesktopFullscreenButton } from "./desktop-fullscreen-button";
import {
  DesktopApps,
  DesktopAudioButton,
  DesktopClipboardButton,
  DesktopPictureInPictureButton,
} from "./desktop-media-buttons";
import { DesktopSizing } from "./desktop-sizing";
import { retainContentFocus } from "./retain-content-focus";

/** Everything that can be done with the screen, above it in the dock and on the Systems page. */
@Component({
  selector: "app-desktop-toolbar",
  imports: [
    DesktopApps,
    DesktopAudioButton,
    DesktopClipboardButton,
    DesktopFullscreenButton,
    DesktopPictureInPictureButton,
    DesktopSizing,
    IconButton,
    TranslatePipe,
  ],
  template: `
    @let view = panel.view();
    <div
      class="desktop-toolbar desktop-toolbar--connection"
      [class.desktop-toolbar--apps]="shown.apps().length > 0"
    >
      <app-desktop-apps />
      <span class="desktop-toolbar__spacer"></span>
      @if (view.controlling) {
        <button
          class="desktop-toolbar-action"
          type="button"
          [attr.aria-label]="'desktop.switchToViewOnly' | t"
          [disabled]="!shown.connected()"
          (click)="releaseControl($event)"
        >
          {{ "desktop.control" | t }}
        </button>
      } @else if (shown.connected()) {
        <span class="desktop-toolbar-mode" role="status">{{ "desktop.viewOnly" | t }}</span>
      }
      <select appDesktopSizing [options]="view.sizing"></select>
      <app-desktop-clipboard-button />
      <app-desktop-audio-button />
      <app-desktop-picture-in-picture-button />
      @if (view.workspaceControls) {
        <button
          appIconButton
          class="desktop-window-button"
          [size]="28"
          [icon]="icons.externalLink"
          [label]="'desktop.openWindow' | t"
          [tooltip]="'desktop.openWindowTooltip' | t"
          (click)="panel.openWindow()"
        ></button>
        <app-desktop-fullscreen-button [controller]="view.fullscreenMode" />
      }
      @let disconnectLabel = "desktop.disconnect" | t;
      <button
        class="desktop-toolbar-action desktop-disconnect-button"
        type="button"
        [attr.title]="disconnectLabel"
        [attr.aria-label]="disconnectLabel"
        (click)="disconnect($event)"
      >
        {{ disconnectLabel }}
      </button>
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopToolbar {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly icons = DESKTOP_ICONS;

  protected releaseControl(event: Event): void {
    retainContentFocus(event);
    this.panel.view().onControlToggle();
  }

  protected disconnect(event: Event): void {
    retainContentFocus(event);
    this.panel.view().onDisconnect();
  }
}
