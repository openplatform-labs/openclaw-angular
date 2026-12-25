import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { createGroupMenu, createSessionMenuProps } from "../../../shared/session-actions";
import { SessionGroupMenuPanel } from "../../../shared/session-actions/views/session-group-menu-panel";
import { SessionMenuPanel } from "../../../shared/session-actions/views/session-menu-panel";
import { SidebarCatalogMenu } from "../catalogs/sidebar-catalog-menu";
import type { SidebarHost } from "../frame/sidebar-context";
import { publication } from "../sessions/session-list-host";
import { CatalogViewMenu } from "./catalog-view-menu";
import { SidebarCreateAgent } from "./create-agent-dialog";
import { SidebarSectionFilterMenu } from "./filter-menus";
import { PluginNavigationMenu } from "./plugin-navigation-menu";
import { RailPinMenu } from "./rail-pin-menu";
import { SidebarSessionSortMenu } from "./session-sort-menu";
import { SidebarAgentMenu } from "./sidebar-agent-menu";
import { SidebarIdentityMenu, type IdentityMenuExtension } from "./sidebar-identity-menu";
import { menusController } from "./sidebar-menus";

/** Every menu of the sidebar, each on screen while the state says so. SidebarMenusView loads it. */
@Component({
  selector: "app-sidebar-menu-panels",
  imports: [
    CatalogViewMenu,
    PluginNavigationMenu,
    RailPinMenu,
    SessionGroupMenuPanel,
    SessionMenuPanel,
    SidebarAgentMenu,
    SidebarCatalogMenu,
    SidebarCreateAgent,
    SidebarIdentityMenu,
    SidebarSectionFilterMenu,
    SidebarSessionSortMenu,
  ],
  template: `
    @let open = menus();
    @for (position of present(open.railPinMenuPosition); track position) {
      <app-rail-pin-menu [host]="host()" [position]="position" />
    }
    @for (position of present(open.pluginNavigationMenuPosition); track position) {
      <app-plugin-navigation-menu [host]="host()" [position]="position" />
    }
    @for (position of present(open.agentMenuPosition); track position) {
      <app-sidebar-agent-menu [host]="host()" [position]="position" />
    }
    @if (open.agentCreateDialogOpen) {
      <app-sidebar-create-agent [host]="host()" />
    }
    @for (position of present(open.identityMenuPosition); track position) {
      <app-sidebar-identity-menu
        [host]="host()"
        [position]="position"
        [extension]="identityExtension()"
      />
    }
    @for (position of present(open.sessionSortMenuPosition); track position) {
      <app-sidebar-session-sort-menu [host]="host()" />
    }
    @for (position of present(open.peopleFilterMenuPosition); track position) {
      <app-sidebar-section-filter-menu menu="peopleFilter" [host]="host()" [position]="position" />
    }
    @for (position of present(open.automationsFilterMenuPosition); track position) {
      <app-sidebar-section-filter-menu
        menu="automationsFilter"
        [host]="host()"
        [position]="position"
      />
    }
    @for (position of present(open.catalogViewMenuPosition); track position) {
      <app-catalog-view-menu [host]="host()" [position]="position" />
    }
    <openclaw-session-menu [props]="sessionMenu()()" />
    <openclaw-session-group-menu [menu]="groupMenu()()" />
    <openclaw-catalog-session-menu
      [host]="host().owner"
      [menu]="open.catalogMenu"
      [publication]="published()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarMenuPanels {
  readonly host = input.required<SidebarHost>();
  /** The account outside the Gateway, in the identity menu. */
  readonly identityExtension = input<IdentityMenuExtension>();

  protected readonly menus = computed(() => menusController(this.host()));
  protected readonly published = computed(() => publication(this.host())());
  protected readonly sessionMenu = computed(() =>
    createSessionMenuProps(this.host(), this.menus().sessions),
  );
  protected readonly groupMenu = computed(() =>
    createGroupMenu(this.host(), this.menus().sessions),
  );

  /** A menu that opens at another place is a new one, so each position gets an element. */
  protected present<T>(position: T | null): readonly T[] {
    return position === null ? [] : [position];
  }
}
