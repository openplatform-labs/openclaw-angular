import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { isIconName } from "@ui/components/icon-data.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { ToastService } from "../../../core/toasts/toast.service";
import type { MenuItem } from "../../../shared/floating/menu";
import type { SidebarHost } from "../frame/sidebar-context";
import { SidebarDropdown, sidebarMenuAction } from "./sidebar-dropdown";
import { menusController, type PluginNavigationMenuPosition } from "./sidebar-menus";

/** What a plugin offers at the link to its page. */
@Component({
  selector: "app-plugin-navigation-menu",
  imports: [SidebarDropdown],
  template: `
    <app-sidebar-dropdown
      panelClass="sidebar-plugin-navigation-menu"
      [label]="position().entry.value.label"
      [position]="position()"
      [anchor]="menus().trigger('pluginNavigation')"
      [items]="items()"
      (itemSelect)="run($event)"
      (closed)="menus().closePositionedMenu('pluginNavigation')"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginNavigationMenu {
  readonly host = input.required<SidebarHost>();
  readonly position = input.required<PluginNavigationMenuPosition>();

  protected readonly menus = computed(() => menusController(this.host()));
  private readonly toasts = inject(ToastService);
  protected readonly items = computed((): MenuItem[] =>
    (this.position().entry.value.actions ?? []).map(({ id, label, icon, destructive }) =>
      sidebarMenuAction(id, label, isIconName(icon) ? icon : undefined, {
        ...(destructive && { variant: "danger", class: "session-menu__item--destructive" }),
      }),
    ),
  );

  protected async run(event: CustomEvent<MenuItem>): Promise<void> {
    event.preventDefault();
    const { toasts } = this;
    const { entry } = this.position();
    const { owner } = this.host();
    const trigger = this.menus().trigger("pluginNavigation");
    // The action may open something that takes the focus.
    this.menus().closePositionedMenu("pluginNavigation", { restoreFocus: true });
    const action = entry.value.actions?.find(({ id }) => id === event.detail.id);
    if (!action || entry.signal.aborted || !trigger?.isConnected) {
      return;
    }
    try {
      await action.run();
    } catch (error) {
      if (!entry.signal.aborted) {
        owner.sessionDataContext?.plugins.reportError(entry.pluginId, error);
        toasts.show({ severity: "error", message: formatUiError(error) });
      }
    }
  }
}
