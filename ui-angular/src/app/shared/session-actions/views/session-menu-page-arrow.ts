import { ChangeDetectionStrategy, Component } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../carbon/icon.directive";

/** At the end of a row that leads to another page of the menu. */
@Component({
  selector: "app-session-menu-page-arrow",
  imports: [IconDirective],
  template: `<svg [appIcon]="icon"></svg>`,
  styles: `
    :host {
      display: inline-flex;
      color: var(--text-tertiary);
    }

    svg {
      width: 14px;
      height: 14px;
      stroke-width: 1.75px;
    }

    :host(:dir(rtl)) svg {
      transform: scaleX(-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMenuPageArrow {
  protected readonly icon = iconData.chevronRight;
}
