import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { I18nService } from "../../../core/i18n/i18n.service";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { DESKTOP_ICONS } from "../desktop-icons";

/** Opens the desktop in a window of its own, in a bar of a chat pane. */
@Component({
  selector: "a[appDesktopOpenWindow]",
  imports: [IconDirective],
  template: `<svg [appIcon]="icon"></svg>`,
  host: {
    class: "session-panel-rail__button desktop-open-window",
    target: "_blank",
    rel: "noopener",
    "[attr.href]": "href()",
    "[attr.title]": "i18n.t('desktop.openWindowTooltip')",
    "[attr.aria-label]": "i18n.t('desktop.openWindow')",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopOpenWindow {
  readonly href = input.required<string>({ alias: "appDesktopOpenWindow" });

  protected readonly i18n = inject(I18nService);
  protected readonly icon = DESKTOP_ICONS.externalLink;
}
