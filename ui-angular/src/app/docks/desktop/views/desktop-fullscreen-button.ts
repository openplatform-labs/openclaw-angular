import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";
import type { DesktopFullscreen } from "../desktop-fullscreen";
import { DESKTOP_ICONS } from "../desktop-icons";

/** In a browser without fullscreen mode it stays usable, and a click says why nothing happens. */
@Component({
  selector: "app-desktop-fullscreen-button",
  imports: [IconButton, TranslatePipe],
  template: `
    <button
      appIconButton
      class="desktop-fullscreen-button"
      [size]="28"
      [icon]="controller().active() ? icons.minimize : icons.maximize"
      [label]="labelKey() | t"
      [pressed]="controller().active()"
      [attr.aria-disabled]="!controller().supported()"
      (click)="toggle($event)"
    ></button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopFullscreenButton {
  readonly controller = input.required<DesktopFullscreen>();

  protected readonly icons = DESKTOP_ICONS;
  protected readonly labelKey = computed(() =>
    this.controller().active()
      ? "desktop.exitFullscreen"
      : this.controller().supported()
        ? "desktop.enterFullscreen"
        : "desktop.fullscreenUnavailable",
  );

  protected toggle({ currentTarget: button }: Event): void {
    if (button instanceof HTMLButtonElement) {
      void this.controller().toggle(button);
    }
  }
}
