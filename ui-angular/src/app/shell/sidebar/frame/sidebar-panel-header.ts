import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  type TemplateRef,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { titleForRoute } from "@ui/app-navigation.ts";
import { beginNativeWindowDrag } from "@ui/app/native-window-drag.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { navigationSectionForPage } from "@ui/plugins/navigation-sections.ts";
import { automationsFiltered } from "../views/substitutes/automations-filter";
import { SidebarCollapseToggle } from "./sidebar-collapse-toggle";
import { SIDEBAR_HOST } from "./sidebar-context";
import type { SidebarFilterMenu } from "./sidebar-menus";
import { SidebarPanelFilter } from "./sidebar-panel-filter";

type Panel = {
  readonly title: string | undefined;
  readonly filter?: Exclude<SidebarFilterMenu, "sessionSort">;
};

/** The title of the open section with its filter, or the toolbar of the session list. */
@Component({
  selector: "app-sidebar-panel-header",
  imports: [NgTemplateOutlet, SidebarCollapseToggle, SidebarPanelFilter],
  template: `
    <div
      class="sidebar-panel-header"
      [class.sidebar-session-toolbar]="!panel()"
      (mousedown)="dragWindow($event)"
    >
      @if (panel(); as panel) {
        <span class="sidebar-panel-header__title">{{ panel.title }}</span>
        @if (panel.filter; as menu) {
          <app-sidebar-panel-filter
            [class.sidebar-online__filter-toggle]="menu === 'peopleFilter'"
            [menus]="host.menus"
            [menu]="menu"
            [filtered]="filtered()"
            [title]="filterTitle()"
          />
        }
        <openclaw-sidebar-collapse-toggle (toggle)="host.owner.onToggleSidebar?.()" />
      } @else {
        <ng-container [ngTemplateOutlet]="toolbar()" />
      }
    </div>
  `,
  styleUrl: "./styles/panel-header.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPanelHeader {
  /** For the session list. */
  readonly toolbar = input.required<TemplateRef<unknown>>();

  protected readonly host = inject(SIDEBAR_HOST);
  protected readonly dragWindow = beginNativeWindowDrag;
  private readonly view = this.host.select((owner) => owner.navigationView);
  private readonly pluginTitle = this.host.select(
    (owner) =>
      navigationSectionForPage(owner.pluginNavigation(), owner.activePluginTabId)?.value.label,
  );
  private readonly peopleFiltered = this.host.select(
    ({ people }) => people.statusFilter === "running" || people.presenceFilter === "all",
  );

  protected readonly panel = computed((): Panel | null => {
    switch (this.view()) {
      case "portals":
        return { title: titleForRoute("portals", t) };
      case "automations":
        return { title: titleForRoute("cron", t), filter: "automationsFilter" };
      case "online":
        return { title: t("presence.peopleTitle"), filter: "peopleFilter" };
      case "customize":
        return { title: titleForRoute("plugins", t) };
      case "plugin":
        return { title: this.pluginTitle() };
      case "sessions": {
        const page = this.host.contextual();
        return page ? { title: titleForRoute(page.key, t) } : null;
      }
      default:
        return null;
    }
  });
  protected readonly filtered = computed(() =>
    this.panel()?.filter === "peopleFilter" ? this.peopleFiltered() : automationsFiltered(),
  );
  protected readonly filterTitle = computed(() =>
    t(
      this.panel()?.filter === "peopleFilter"
        ? "presence.filters.label"
        : "chat.sidebar.menuFilters",
    ),
  );
}
