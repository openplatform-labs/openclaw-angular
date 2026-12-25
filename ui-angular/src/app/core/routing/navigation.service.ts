import { computed, inject, Injectable } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { NavigationEnd, Router } from "@angular/router";
import {
  routeIdFromPath,
  pathForRoute,
  sameRouteLocation,
  type RouteId,
} from "@ui/app-route-paths.ts";
import { filter, map } from "rxjs";
import { CONTROL_UI_BASE_PATH } from "./base-path";
import { formatLocation, parseLocation, stripBasePath, type RouteLocation } from "./route-location";

export type NavigationTarget = Partial<RouteLocation>;

/** Route-id navigation with the semantics of ApplicationContext.navigate and replace. */
@Injectable({ providedIn: "root" })
export class NavigationService {
  private readonly router = inject(Router);
  readonly basePath = inject(CONTROL_UI_BASE_PATH);

  /** Settled location without the base path. */
  readonly location = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => parseLocation(event.urlAfterRedirects)),
    ),
    { initialValue: parseLocation(this.router.url), equal: sameRouteLocation },
  );
  readonly routeId = computed(() => routeIdFromPath(this.location().pathname));

  /** Pushes a history entry, or replaces it when the location does not change. */
  navigate(routeId: RouteId, target?: NavigationTarget): Promise<boolean> {
    return this.go(routeId, target, false);
  }

  replace(routeId: RouteId, target?: NavigationTarget): Promise<boolean> {
    return this.go(routeId, target, true);
  }

  /** Address for an href attribute, including the base path. */
  href(routeId: RouteId, target?: NavigationTarget): string {
    return `${this.basePath}${formatLocation(this.resolve(routeId, target))}`;
  }

  private go(
    routeId: RouteId,
    target: NavigationTarget | undefined,
    replaceUrl: boolean,
  ): Promise<boolean> {
    const next = this.resolve(routeId, target);
    return this.router.navigateByUrl(formatLocation(next), {
      replaceUrl: replaceUrl || sameRouteLocation(next, this.location()),
    });
  }

  private resolve(routeId: RouteId, target: NavigationTarget = {}): RouteLocation {
    return {
      pathname: target.pathname
        ? stripBasePath(target.pathname, this.basePath)
        : pathForRoute(routeId),
      search: target.search ?? "",
      hash: target.hash ?? "",
    };
  }
}
