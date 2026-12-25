import { DestroyRef, inject } from "@angular/core";
import { Router } from "@angular/router";
import { routeIdFromPath, sameRouteLocation, setPluginTabSlugs } from "@ui/app-route-paths.ts";
import { APPLICATION_GATEWAY } from "../gateway/gateway.service";
import { canonicalLocation } from "./canonical-location";
import { parseLocation } from "./route-location";

/**
 * Plugin tabs own top-level paths that only a hello announces. Re-reads the current URL when
 * the set changes, so a bookmark opened before the connection still reaches its tab.
 */
export function connectPluginTabRoutes(): void {
  const gateway = inject(APPLICATION_GATEWAY);
  const router = inject(Router);
  let hello = gateway.snapshot.hello;
  setPluginTabSlugs(hello?.controlUiTabs);
  const stop = gateway.subscribe((snapshot) => {
    if (snapshot.hello === hello) {
      return;
    }
    hello = snapshot.hello;
    const location = parseLocation(router.url);
    const previousRoute = routeIdFromPath(location.pathname);
    setPluginTabSlugs(hello?.controlUiTabs);
    if (
      snapshot.phase === "connected" &&
      router.navigated &&
      (routeIdFromPath(location.pathname) !== previousRoute ||
        !sameRouteLocation(location, canonicalLocation(location)))
    ) {
      void router.navigateByUrl(router.url, { onSameUrlNavigation: "reload", replaceUrl: true });
    }
  });
  inject(DestroyRef).onDestroy(stop);
}
