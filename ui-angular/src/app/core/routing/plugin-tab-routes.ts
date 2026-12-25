import { DestroyRef, inject } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import { routeIdFromPath, sameRouteLocation, setPluginTabSlugs } from "@ui/app-route-paths.ts";
import { APPLICATION_GATEWAY } from "../gateway/gateway.service";
import { canonicalLocation } from "./canonical-location";
import { parseLocation } from "./route-location";

type Tabs = Parameters<typeof setPluginTabSlugs>[0];

/**
 * Plugin tabs own top-level paths that only a hello announces. Re-reads the current URL when
 * the set changes, so a bookmark opened before the connection still reaches its tab. A hello
 * that arrives while the first page is still loading is looked at once that page is open.
 */
export function connectPluginTabRoutes(): void {
  const gateway = inject(APPLICATION_GATEWAY);
  const router = inject(Router);
  let hello = gateway.snapshot.hello;
  /** The tabs known when the first page began to load, if a hello changed them since. */
  let startedWith: { tabs: Tabs } | undefined;
  setPluginTabSlugs(hello?.controlUiTabs);

  const recheck = (previousTabs: Tabs) => {
    const location = parseLocation(router.url);
    setPluginTabSlugs(previousTabs);
    const previousRoute = routeIdFromPath(location.pathname);
    setPluginTabSlugs(hello?.controlUiTabs);
    if (
      routeIdFromPath(location.pathname) !== previousRoute ||
      !sameRouteLocation(location, canonicalLocation(location))
    ) {
      void router.navigateByUrl(router.url, { onSameUrlNavigation: "reload", replaceUrl: true });
    }
  };

  const stop = gateway.subscribe((snapshot) => {
    if (snapshot.hello === hello) {
      return;
    }
    const previousTabs = hello?.controlUiTabs;
    hello = snapshot.hello;
    setPluginTabSlugs(hello?.controlUiTabs);
    if (!router.navigated) {
      startedWith ??= { tabs: previousTabs };
    } else if (snapshot.phase === "connected") {
      recheck(previousTabs);
    }
  });
  const opened = router.events.subscribe((event) => {
    if (event instanceof NavigationEnd && startedWith) {
      const { tabs } = startedWith;
      startedWith = undefined;
      if (gateway.snapshot.phase === "connected") {
        recheck(tabs);
      }
    }
  });
  inject(DestroyRef).onDestroy(() => {
    stop();
    opened.unsubscribe();
  });
}
