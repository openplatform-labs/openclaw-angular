import { inject } from "@angular/core";
import { Router } from "@angular/router";
import type { RouterHistory } from "@openclaw/uirouter";
import { sameRouteLocation } from "@ui/app-route-paths.ts";
import { APPLICATION_ROUTER } from "../routing/application-router";
import { canonicalLocation } from "../routing/canonical-location";
import { NavigationService } from "../routing/navigation.service";
import { formatLocation, stripBasePath } from "../routing/route-location";

export type StartupHistory = Pick<RouterHistory, "location" | "replace" | "listen">;

/**
 * The address during startup, base path included. Until the Angular Router reads it the address can
 * be replaced freely. Afterwards every change must go through the router.
 */
export function createStartupHistory(browser: RouterHistory): StartupHistory {
  const router = inject(Router);
  const applicationRouter = inject(APPLICATION_ROUTER);
  const { basePath } = inject(NavigationService);
  const opened = browser.location();
  const canonicalOpened = canonicalLocation(opened, basePath);
  const routed = () => router.navigated || router.currentNavigation() !== null;

  return {
    location() {
      if (!routed()) {
        return browser.location();
      }
      const { location } = applicationRouter.getState();
      // The router shortens the opening address, for example "/" to "/chat". It is still that one.
      return sameRouteLocation(location, canonicalOpened) ? opened : location;
    },
    replace(location) {
      if (!routed()) {
        browser.replace(location);
        return;
      }
      const url = formatLocation({
        ...location,
        pathname: stripBasePath(location.pathname, basePath),
      });
      router.navigateByUrl(url, { replaceUrl: true }).catch((error: unknown) => {
        console.error("[openclaw] route navigation failed", error);
      });
    },
    listen: (listener) => browser.listen(listener),
  };
}
