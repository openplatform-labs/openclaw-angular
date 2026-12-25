import { inject } from "@angular/core";
import { RedirectCommand, Router, type CanActivateChildFn } from "@angular/router";
import { sameRouteLocation } from "@ui/app-route-paths.ts";
import { canonicalLocation } from "./canonical-location";
import { formatLocation, parseLocation } from "./route-location";

export const canonicalRedirectGuard: CanActivateChildFn = (_route, state) => {
  const location = parseLocation(state.url);
  const canonical = canonicalLocation(location);
  return (
    sameRouteLocation(location, canonical) ||
    new RedirectCommand(inject(Router).parseUrl(formatLocation(canonical)), { replaceUrl: true })
  );
};
