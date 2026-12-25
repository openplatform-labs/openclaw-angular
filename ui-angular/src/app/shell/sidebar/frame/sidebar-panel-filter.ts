import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { SidebarFilterMenu, SidebarMenus } from "./sidebar-menus";

export type SidebarFilterMenus = Pick<
  SidebarMenus,
  "togglePositionedMenu" | `${SidebarFilterMenu}MenuPosition`
>;

/** Opens the filters of a sidebar list. It stays bright while one of them hides rows. */
@Component({
  selector: "app-sidebar-panel-filter",
  imports: [IconDirective],
  template: `
    <button
      #button
      type="button"
      class="sidebar-session-toolbar__button sidebar-session-sort"
      aria-haspopup="dialog"
      [class.sidebar-session-sort--filtered]="filtered()"
      [attr.title]="title()"
      [attr.aria-label]="label() ?? title()"
      [attr.aria-description]="description()"
      [attr.aria-expanded]="open()"
      (click)="menus().togglePositionedMenu(menu(), button)"
    >
      <svg [appIcon]="icon"></svg>
    </button>
  `,
  styleUrl: "./styles/panel-header.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPanelFilter {
  readonly menus = input.required<SidebarFilterMenus>();
  readonly menu = input.required<SidebarFilterMenu>();
  readonly filtered = input(false, { transform: booleanAttribute });
  readonly title = input.required<string>();
  readonly label = input<string>();
  readonly description = input<string>();

  protected readonly icon = iconFor("listFilter");

  protected open(): boolean {
    const menus = this.menus();
    switch (this.menu()) {
      case "peopleFilter":
        return menus.peopleFilterMenuPosition !== null;
      case "automationsFilter":
        return menus.automationsFilterMenuPosition !== null;
      case "sessionSort":
        return menus.sessionSortMenuPosition !== null;
    }
  }
}
