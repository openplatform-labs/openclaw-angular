import { sidebarViewForPage } from "@ui/app-navigation.ts";
import { pluginTabKey, pluginTabRefFromSearch } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { AppSidebarBase } from "@ui/components/app-sidebar-base.ts";
import {
  navigationSectionForPage,
  pluginPageKeyForRoute,
} from "@ui/plugins/navigation-sections.ts";
import { renderedRouteMatch } from "./substitutes/sidebar-context-state";

type PageViewOwner = Pick<AppSidebarBase, "navigationView" | "sidebarAlongsidePage"> & {
  invalidate(): void;
};

/**
 * Opens the sidebar view that belongs to a page when the page changes. A view that the user
 * opens afterwards stays until the next change. The list of portals shows only beside its page.
 */
export function createSidebarPageView(context: ApplicationContext, owner: PageViewOwner) {
  let previous = "";

  const synchronize = () => {
    const state = context.router.getState();
    const presented = renderedRouteMatch(state);
    const routeId = presented?.routeId;
    if (!routeId) {
      return;
    }
    const location = presented.location;
    const plugin =
      routeId === "plugin"
        ? pluginTabRefFromSearch(location.search, location.pathname, context.basePath)
        : undefined;
    const pluginKey = pluginPageKeyForRoute(
      routeId,
      plugin && pluginTabKey(plugin),
      context.gateway.snapshot.hello?.controlUiTabs ?? [],
    );
    const section = Boolean(
      navigationSectionForPage(context.plugins.registrations("navigation"), pluginKey),
    );
    const destination = state.pendingMatches[0] ?? state.matches[0];
    const navigating =
      destination?.cause === "navigation" &&
      (destination.isFetching !== false || destination.preload);
    const view = sidebarViewForPage(routeId, section);
    const alongside = owner.sidebarAlongsidePage;
    const leavesPortals = !alongside && owner.navigationView === "portals";
    const selection = JSON.stringify([
      destination?.id,
      state.pendingMatches.length > 0,
      navigating,
      routeId,
      pluginKey,
      section,
      view === "portals" && alongside,
    ]);
    if (selection === previous && !leavesPortals) {
      return;
    }
    previous = selection;
    const next =
      (view === "portals" && !alongside ? undefined : view) ??
      (leavesPortals ? "sessions" : undefined);
    if (next && owner.navigationView !== next) {
      owner.navigationView = next;
      owner.invalidate();
    }
  };

  return {
    synchronize,
    /** The saved sidebar brings the view of the previous page, which may be another one. */
    restored(): void {
      previous = "";
      synchronize();
    },
    connect(): () => void {
      const stops = [
        context.router.subscribe(synchronize),
        context.plugins.subscribe(synchronize),
        context.gateway.subscribe(synchronize),
      ];
      synchronize();
      return () => stops.forEach((stop) => stop());
    },
  };
}
