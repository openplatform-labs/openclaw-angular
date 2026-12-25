import { ChangeDetectionStrategy, Component, inject, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { TerminalRef } from "../../terminal/terminal-ref.directive";
import { DESKTOP_ICONS } from "../desktop-icons";
import { DesktopPanelModel } from "../desktop-panel";
import { DesktopPresentation } from "../desktop-presentation";
import {
  DesktopAudioButton,
  DesktopClipboardButton,
  DesktopPictureInPictureButton,
} from "./desktop-media-buttons";
import { DesktopSizing } from "./desktop-sizing";
import { createReturningFocus } from "./retain-content-focus";

/** The screen in a window of its own, with controls below it that a thumb can reach. */
@Component({
  selector: "app-desktop-touch-controls",
  imports: [
    DesktopAudioButton,
    DesktopClipboardButton,
    DesktopPictureInPictureButton,
    DesktopSizing,
    IconDirective,
    PanelLoadingSkeleton,
    TerminalRef,
    TranslatePipe,
  ],
  template: `
    @let view = panel.view();
    @let keyboard = view.mobileKeyboard;
    <div class="desktop-stage">
      <div class="desktop-surface" [terminalRef]="view.surfaceRef"></div>
      @if (!shown.connected()) {
        <app-panel-loading-skeleton
          overlay
          variant="desktop"
          [label]="'desktop.connecting' | t"
        />
      }
      <textarea
        class="desktop-keyboard-input"
        inputmode="text"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        tabindex="-1"
        [terminalRef]="keyboard.inputRef"
        [attr.aria-label]="'desktop.keyboardInput' | t"
        [disabled]="!shown.connected() || !view.controlling"
        (keydown)="keyboard.handleKeyboardEvent($event)"
        (keyup)="keyboard.handleKeyboardEvent($event)"
        (input)="keyboard.handleInput($event)"
      ></textarea>
    </div>
    <nav class="desktop-touch-toolbar" [attr.aria-label]="'desktop.touchControls' | t">
      <app-desktop-clipboard-button />
      <div class="desktop-touch-actions">
        <app-desktop-audio-button touch />
        <app-desktop-picture-in-picture-button touch />
        <button
          class="desktop-touch-action desktop-touch-action--control"
          type="button"
          [attr.aria-label]="
            (view.controlling ? 'desktop.switchToViewOnly' : 'desktop.takeControl') | t
          "
          [attr.aria-pressed]="view.controlling"
          [disabled]="!shown.connected()"
          (click)="toggleControl($event)"
        >
          <span class="desktop-touch-action__icon" aria-hidden="true">
            <svg [appIcon]="view.controlling ? icons.hand : icons.eye"></svg>
          </span>
          <span class="desktop-touch-action__label">{{
            (view.controlling ? "desktop.control" : "desktop.takeControl") | t
          }}</span>
        </button>
        @let keyboardLabel = "desktop.keyboard" | t;
        <button
          class="desktop-touch-action"
          type="button"
          [attr.aria-label]="keyboardLabel"
          [disabled]="!shown.connected() || !view.controlling"
          (click)="keyboard.focus($event)"
        >
          <span class="desktop-touch-action__icon" aria-hidden="true">
            <svg [appIcon]="icons.keyboard"></svg>
          </span>
          <span class="desktop-touch-action__label">{{ keyboardLabel }}</span>
        </button>
        <select appDesktopSizing [options]="view.sizing"></select>
        @let backLabel = "desktop.back" | t;
        <button
          class="desktop-touch-action"
          type="button"
          [attr.aria-label]="backLabel"
          (click)="panel.view().onDocumentClose()"
        >
          <span class="desktop-touch-action__icon" aria-hidden="true">
            <svg [appIcon]="icons.back"></svg>
          </span>
          <span class="desktop-touch-action__label">{{ backLabel }}</span>
        </button>
      </div>
    </nav>
  `,
  styleUrls: ["../styles/desktop-stage.css", "../styles/desktop-touch.css"],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopTouchControls {
  protected readonly panel = inject(DesktopPanelModel);
  protected readonly shown = inject(DesktopPresentation);
  protected readonly icons = DESKTOP_ICONS;
  private readonly keepFocus = createReturningFocus(this.shown.connected);

  protected toggleControl(event: Event): void {
    this.keepFocus(event);
    this.panel.view().onControlToggle();
  }
}
