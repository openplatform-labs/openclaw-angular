import { computed, DestroyRef, inject, signal, untracked } from "@angular/core";
import { isPluginsHubRoute, parseSidebarEntry, SIDEBAR_NAV_ROUTES } from "@ui/app-navigation.ts";
import {
  navigationDestination,
  navigationItemCurrent,
  type NavigationDestination,
} from "@ui/plugins/navigation-sections.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import type { SidebarSessions } from "../session-data/sidebar-sessions";
import { isSidebarRouteActive } from "../session-data/substitutes/nav-menus";

/** What the plugins add to the navigation, and until they have loaded what they added last time. */
export function sidebarNavigationDestinations(
  owner: Pick<SidebarOwner, "pluginNavigation" | "sidebarSnapshot" | "sidebarPluginSnapshot">,
): NavigationDestination[] {
  const live: NavigationDestination[] = owner.pluginNavigation().map(navigationDestination);
  const saved = owner.sidebarSnapshot ?? owner.sidebarPluginSnapshot;
  if (!saved) {
    return live;
  }
  const registered = new Set(live.map((item) => item.key));
  return live.concat(
    saved.plugins.filter(
      (item): item is typeof item & NavigationDestination =>
        Boolean(item.href) && !registered.has(item.key),
    ),
  );
}

export type SidebarNavigation = ReturnType<typeof createSidebarNavigation>;

/** Which entry of the rail and of the list of pages stands for the open page. */
export function createSidebarNavigation(
  sidebar: Pick<SidebarSessions, "owner" | "select" | "zone">,
) {
  const { owner } = sidebar;
  const context = inject(APPLICATION_CONTEXT);
  const opened = signal(0);
  const changed = () => opened.update((value) => value + 1);
  const stops = [context.router.subscribe(changed), context.plugins.subscribe(changed)];
  inject(DestroyRef).onDestroy(() => stops.forEach((stop) => stop()));

  const publication = sidebar.select(() => ({}));
  const read = <T>(value: () => T) =>
    computed(() => {
      opened();
      publication();
      return untracked(value);
    });

  const destinations = read(() => sidebarNavigationDestinations(owner));
  const page = computed(
    () => {
      opened();
      publication();
      return untracked(() => ({
        route: owner.activeRouteId,
        plugin: owner.activePluginTabId,
        href: window.location.href,
      }));
    },
    {
      equal: (a, b) => a.route === b.route && a.plugin === b.plugin && a.href === b.href,
    },
  );
  /** `section`: the entry also stands for the pages below it. Tracks signals. */
  const current = (key: string, section: boolean): boolean => {
    const { route, plugin } = page();
    if (key.startsWith("portal:")) {
      return (
        route === "portals" &&
        new URLSearchParams(window.location.search).get("portal") === key.slice("portal:".length)
      );
    }
    const items = destinations();
    const item = items.find((candidate) => candidate.key === key);
    return item
      ? navigationItemCurrent(items, item, window.location, section)
      : route === "plugin" && plugin === key;
  };

  /** The pages on the rail, without the sessions that are pinned in the list. */
  const pins = computed(
    (): readonly string[] =>
      sidebar.zone().sidebarEntries.filter((entry) => !entry.startsWith("session:")),
    { equal: (a, b) => a.length === b.length && a.every((entry, index) => entry === b[index]) },
  );
  /** Open pages below another page that have a pin of their own. */
  const openChildren = computed(() => {
    page();
    const items = destinations();
    return items.filter(
      (item) =>
        item.parentKey &&
        pins().some((entry) => entry === `plugin:${item.key}`) &&
        navigationItemCurrent(items, item, window.location, false),
    );
  });
  /** The open page is only in the list of pages: no pin stands for it. */
  const moreHoldsPage = computed(() => {
    const { route, plugin } = page();
    const menuRoute = route && isPluginsHubRoute(route) ? "plugins" : route;
    const listed =
      Boolean(plugin) ||
      (menuRoute !== "sessions" && SIDEBAR_NAV_ROUTES.some((entry) => entry === menuRoute));
    if (!listed) {
      return false;
    }
    return !pins().some((key) => {
      const entry = parseSidebarEntry(key);
      switch (entry?.type) {
        case "route":
          return isSidebarRouteActive(route, entry.route);
        case "portal":
          return current(key, false);
        case "plugin":
          return current(entry.key, true);
        default:
          return false;
      }
    });
  });

  return {
    destinations,
    current,
    pins,
    openChildren,
    moreHoldsPage,
    /** False for a page while one below it is open and has its own pin. */
    standsForSection: (key: string) => !openChildren().some((child) => child.parentKey === key),
  };
}
