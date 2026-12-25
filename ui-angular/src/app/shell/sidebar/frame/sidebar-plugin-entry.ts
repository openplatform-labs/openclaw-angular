import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  untracked,
} from "@angular/core";
import {
  isRouteId,
  pluginTabKey,
  pluginTabLocation,
  routeIdFromPath,
} from "@ui/app-route-paths.ts";
import { isIconName, type IconName } from "@ui/components/icon-data.ts";
import type { SidebarPluginTab } from "@ui/components/sidebar-snapshot-model.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { navigationDestination } from "@ui/plugins/navigation-sections.ts";
import {
  normalizeSessionIconValue,
  SESSION_ICON_SVG_DATA_URL_PREFIX,
} from "@openclaw/gateway-protocol/session-agent-status";
import { PluginSvgIcon } from "../../../shared/cards/plugin-svg-icon";
import { SIDEBAR_HOST } from "./sidebar-context";
import type { PluginNavigation } from "./sidebar-menus";
import { SidebarNavLink } from "./sidebar-nav-link";
import { SidebarRouteEntry } from "./sidebar-route-entry";

/**
 * The link to a page of a plugin, and with `withChildren` those to the pages below it while one of
 * them is open. Until the plugin has loaded, its `tab` from the last visit stands in.
 */
@Component({
  selector: "app-sidebar-plugin-entry",
  imports: [NgTemplateOutlet, PluginSvgIcon, SidebarNavLink, SidebarRouteEntry],
  template: `
    @if (registered(); as entry) {
      @if (children().length > 0) {
        <div class="nav-item-group">
          <ng-container
            [ngTemplateOutlet]="link"
            [ngTemplateOutletContext]="{ $implicit: entry }"
          />
          <ul class="nav-item__children">
            @for (child of children(); track child.key) {
              <li>
                <ng-container
                  [ngTemplateOutlet]="link"
                  [ngTemplateOutletContext]="{ $implicit: child, parent: entry }"
                />
              </li>
            }
          </ul>
        </div>
      } @else {
        <ng-container [ngTemplateOutlet]="link" [ngTemplateOutletContext]="{ $implicit: entry }" />
      }
    } @else if (tab(); as tab) {
      @if (tabRoute(); as route) {
        <app-sidebar-route-entry [route]="route" />
      } @else {
        <a
          appSidebarNavLink
          [href]="tabHref()"
          [label]="tab.label"
          [icon]="tabIcon()"
          [active]="tabActive()"
          (navigate)="openTab()"
        ></a>
      }
    }

    <ng-template #link let-entry let-parent="parent">
      @let item = describe(entry, parent);
      <a
        class="nav-item"
        [class.nav-item--child]="parent"
        [class.nav-item--active]="item.active"
        [attr.href]="item.href"
        [attr.aria-current]="item.active ? 'page' : null"
        [attr.aria-label]="item.label"
        [attr.aria-haspopup]="item.hasActions ? 'menu' : null"
        (contextmenu)="openMenu($event, entry)"
        (keydown)="openMenu($event, entry)"
        (click)="openPage($event, entry)"
      >
        <span class="nav-item__icon" aria-hidden="true">
          @if (item.emoji) {
            <span class="session-glyph__emoji">{{ item.emoji }}</span>
          } @else {
            <app-plugin-svg-icon
              [icon]="item.icon"
              [iconSvg]="item.artwork"
              [size]="16"
              [filled]="item.active"
            />
          }
        </span>
        <span class="nav-item__text">{{ item.label }}</span>
      </a>
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPluginEntry {
  /** `pluginId/navigationId`, as in the entry `plugin:<key>` of the sidebar. */
  readonly key = input.required<string>();
  readonly tab = input<SidebarPluginTab>();
  /** The link also stands for the pages below it. */
  readonly section = input(false, { transform: booleanAttribute });
  readonly withChildren = input(false, { transform: booleanAttribute });

  private readonly host = inject(SIDEBAR_HOST);
  private readonly navigation = this.host.select((owner) => owner.pluginNavigation());

  protected readonly registered = computed(() =>
    this.navigation().find((entry) => entry.key === this.key()),
  );
  protected readonly children = computed((): PluginNavigation[] => {
    const parent = this.registered();
    if (!parent || !this.withChildren()) {
      return [];
    }
    const children = this.navigation()
      .filter(
        (entry) =>
          entry.key !== parent.key && navigationDestination(entry).parentKey === parent.key,
      )
      .toSorted(
        (a, b) =>
          (a.value.order ?? 0) - (b.value.order ?? 0) || a.value.label.localeCompare(b.value.label),
      );
    return [parent, ...children].some((entry) => this.isCurrent(entry)) ? children : [];
  });

  protected readonly tabRoute = computed(() => {
    const placement = this.tab()?.placement;
    const route = placement?.startsWith("route:") ? placement.slice("route:".length) : "";
    return isRouteId(route) ? route : null;
  });
  private readonly tabLocation = computed(() => {
    const tab = this.tab();
    if (!tab?.href) {
      return tab ? pluginTabLocation(tab, this.host.owner.basePath) : null;
    }
    const { pathname, search, hash } = new URL(tab.href, window.location.href);
    return { pathname, search, hash };
  });
  protected readonly tabHref = computed(() => {
    const location = this.tabLocation();
    return location ? `${location.pathname}${location.search}` : "";
  });
  protected readonly tabIcon = computed((): IconName => {
    const icon = this.tab()?.icon;
    return isIconName(icon) ? icon : "plug";
  });
  protected readonly tabActive = computed(() => {
    const tab = this.tab();
    if (!tab) {
      return false;
    }
    return this.host.navigation.current(tab.href ? this.key() : pluginTabKey(tab), this.section());
  });

  protected describe(entry: PluginNavigation, parent?: PluginNavigation) {
    const { icon, label, actions } = entry.value;
    const { href } = navigationDestination(entry);
    const parentIcon = parent?.value.icon;
    const named = isIconName(icon) || isIconName(parentIcon);
    const appearance = icon && !isIconName(icon) ? normalizeSessionIconValue(icon) : null;
    return {
      label,
      href,
      active: this.isCurrent(entry),
      hasActions: Boolean(actions?.length),
      icon: isIconName(icon) ? icon : isIconName(parentIcon) ? parentIcon : ("plug" as const),
      artwork: named ? undefined : entry.navigationIcon,
      emoji: appearance?.startsWith(SESSION_ICON_SVG_DATA_URL_PREFIX) ? null : appearance,
    };
  }

  protected openPage(event: MouseEvent, entry: PluginNavigation): void {
    handleNavigationClick(event, () => entry.host.navigation.openPage(entry.value.page));
  }

  protected openMenu(event: MouseEvent | KeyboardEvent, entry: PluginNavigation): void {
    const trigger = event.currentTarget;
    if (!entry.value.actions?.length || !(trigger instanceof HTMLElement)) {
      return;
    }
    const pointer = event instanceof MouseEvent;
    if (!pointer && event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const { left, bottom } = trigger.getBoundingClientRect();
    this.host.menus.openPluginNavigationMenu(
      entry,
      pointer ? event.clientX : left,
      pointer ? event.clientY : bottom,
      trigger,
    );
  }

  protected openTab(): void {
    const { owner } = this.host;
    const target = untracked(this.tabLocation);
    if (target) {
      const route = this.tab()?.href && routeIdFromPath(target.pathname, owner.basePath);
      owner.onNavigate?.(route || "plugin", target);
    }
  }

  private isCurrent(entry: PluginNavigation): boolean {
    return this.host.navigation.current(entry.key, !this.withChildren() && this.section());
  }
}
