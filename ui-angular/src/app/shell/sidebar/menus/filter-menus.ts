import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { SidebarHost } from "../frame/sidebar-context";
import type { SidebarMenuPosition } from "../frame/sidebar-menus";
import { SectionFilterPopover, type SectionFilterOptions } from "../sessions/section-filter";
import { automationFilterOptions } from "../views/automation-filter-options";
import { peopleFilterOptions } from "../views/people-filter-options";
import { ownerReader } from "../views/sidebar-view-host";
import { menusController } from "./sidebar-menus";

/** Which people or which automations the sidebar lists. */
@Component({
  selector: "app-sidebar-section-filter-menu",
  imports: [SectionFilterPopover],
  template: `
    <app-section-filter-popover
      [options]="options()"
      [anchor]="menus().trigger(menu())"
      [commit]="commit"
      (close)="menus().closePositionedMenu(menu(), { restoreFocus: $event })"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarSectionFilterMenu {
  readonly host = input.required<SidebarHost>();
  readonly menu = input.required<"peopleFilter" | "automationsFilter">();
  readonly position = input.required<SidebarMenuPosition>();

  protected readonly menus = computed(() => menusController(this.host()));
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly read = ownerReader(this.host, () => undefined);
  /** The preferences for people change in place, so each publication brings new options. */
  private readonly people = this.read((owner) => peopleFilterOptions(owner.people));
  protected readonly options = computed((): SectionFilterOptions =>
    this.menu() === "peopleFilter" ? this.people() : automationFilterOptions(this.context),
  );

  /** A choice counts only in the menu that is still open. */
  protected readonly commit = (update: () => void) => {
    const menus = this.menus();
    if (menus[`${this.menu()}MenuPosition`] === this.position()) {
      update();
      menus.closePositionedMenu(this.menu(), { restoreFocus: true });
    }
  };
}
