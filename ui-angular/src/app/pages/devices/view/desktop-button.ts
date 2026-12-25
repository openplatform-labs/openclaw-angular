import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { openDesktopFocus } from "@ui/components/desktop/desktop-focus-window.ts";
import { registerDevicesEnglish } from "@ui/i18n/locales/en-devices.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { NavigationService } from "../../../core/routing/navigation.service";
import { CdsButton } from "../../../shared/carbon/elements/button";

registerEnglishCatalog(registerDevicesEnglish);

/** Opens the desktop of a device in a window of its own. */
@Component({
  selector: "app-device-desktop-button",
  imports: [CdsButton, TranslatePipe],
  template: `
    <cds-button
      class="device-entry__desktop"
      size="sm"
      kind="tertiary"
      data-device-action="desktop"
      [title]="'devices.inventory.desktopOpenWindowTooltip' | t"
      (click)="open()"
      >{{ "devices.inventory.openDesktop" | t }}</cds-button
    >
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeviceDesktopButton {
  readonly environmentId = input.required<string>();
  private readonly basePath = inject(NavigationService).basePath;

  protected open(): void {
    openDesktopFocus(this.basePath, this.environmentId());
  }
}
