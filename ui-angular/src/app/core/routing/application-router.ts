import { Location } from "@angular/common";
import { DestroyRef, inject, InjectionToken } from "@angular/core";
import {
  NavigationCancel,
  NavigationCancellationCode,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  NavigationStart,
  Router,
  type Route,
  type Routes,
} from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import {
  locationForRoute,
  routeIdFromPath,
  sameRouteLocation,
  type RouteId,
} from "@ui/app-route-paths.ts";
import type { ApplicationContext, ApplicationNavigationOptions } from "@ui/app/context.ts";
import { canonicalLocation } from "./canonical-location";
import { NavigationService } from "./navigation.service";
import { formatLocation, parseLocation, stripBasePath } from "./route-location";

type UiRouter = ApplicationContext["router"];
export type ApplicationRouterState = ReturnType<UiRouter["getState"]>;
type RouteMatch = ApplicationRouterState["matches"][number];

export type ApplicationRouter = ReturnType<typeof createApplicationRouter>;

export const APPLICATION_ROUTER = new InjectionToken<ApplicationRouter>("ApplicationRouter", {
  providedIn: "root",
  factory: createApplicationRouter,
});

/**
 * The Angular Router with the state and navigation semantics that ui/src modules read from
 * ApplicationContext. Locations include the base path here, unlike NavigationService.location().
 * A match carries no data or module: Angular pages load their own.
 */
export function createApplicationRouter() {
  const router = inject(Router);
  const browser = inject(Location);
  const navigation = inject(NavigationService);
  const { basePath } = navigation;
  const listeners = new Set<(state: ApplicationRouterState) => void>();
  const reloads = new Map<RouteId, Set<() => unknown>>();
  let intercept: ((location: RouteLocation) => boolean) | undefined;
  let pendingId: number | undefined;

  const absolute = (location: RouteLocation): RouteLocation => ({
    ...location,
    pathname: `${basePath}${location.pathname}`,
  });
  const relative = (location: RouteLocation): RouteLocation => ({
    ...location,
    pathname: stripBasePath(location.pathname, basePath),
  });
  const routeIdOf = (location: RouteLocation) => routeIdFromPath(location.pathname, basePath);

  const settledState = (
    location: RouteLocation,
    previous?: ApplicationRouterState,
  ): ApplicationRouterState => {
    const routeId = routeIdOf(location);
    return {
      location,
      resolvedLocation: location,
      status: routeId ? "success" : opensNotFound(router) ? "notFound" : "idle",
      matches: routeId ? [settledMatch(routeId, location, previous)] : [],
      pendingMatches: [],
      cachedMatches: [],
    };
  };
  /** The first page did not load. For ui/src it is the open one, and the shell appears around it. */
  const failedState = (location: RouteLocation, error: unknown): ApplicationRouterState => {
    const routeId = routeIdOf(location);
    return {
      location,
      resolvedLocation: location,
      status: "error",
      matches: routeId
        ? [{ ...pendingMatch(routeId, location), status: "error", isFetching: false, error }]
        : [],
      pendingMatches: [],
      cachedMatches: [],
    };
  };
  let settled: ApplicationRouterState = router.navigated
    ? settledState(absolute(parseLocation(router.url)))
    : {
        location: absolute(parseLocation(router.url)),
        resolvedLocation: null,
        status: "idle",
        matches: [],
        pendingMatches: [],
        cachedMatches: [],
      };
  let state = settled;

  const publish = (next: ApplicationRouterState) => {
    state = next;
    for (const listener of [...listeners]) {
      listener(next);
    }
  };
  /** ui/src detects a navigation by comparing location objects, so an unchanged one is kept. */
  const keepIdentity = (location: RouteLocation) =>
    [state.location, settled.location].find((known) => sameRouteLocation(known, location)) ??
    location;
  const abandonPending = () => {
    pendingId = undefined;
    for (const match of state.pendingMatches) {
      match.abortController.abort();
    }
  };

  const started = (event: NavigationStart) => {
    const target = absolute(canonicalLocation(parseLocation(event.url)));
    if (router.navigated && intercept?.(target)) {
      router.currentNavigation()?.abort();
      return;
    }
    const location = keepIdentity(target);
    const routeId = routeIdOf(location);
    const pending = state.pendingMatches.find(
      (match) => match.routeId === routeId && match.location === location,
    );
    if (!pending) {
      abandonPending();
    }
    pendingId = event.id;
    const open = settled.matches[0];
    const opensOther = routeId !== null && (open?.routeId !== routeId || open.status === "error");
    publish({
      ...settled,
      location,
      status: opensOther || routeId === null ? "loading" : settled.status,
      pendingMatches: opensOther ? [pending ?? pendingMatch(routeId, location)] : [],
    });
  };

  const subscription = router.events.subscribe((event) => {
    if (event instanceof NavigationStart) {
      started(event);
    } else if (event instanceof NavigationEnd) {
      const next = settledState(
        keepIdentity(absolute(parseLocation(event.urlAfterRedirects))),
        state,
      );
      if (next.matches[0]?.id !== state.pendingMatches[0]?.id) {
        abandonPending();
      }
      pendingId = undefined;
      settled = next;
      publish(next);
    } else if (event instanceof NavigationSkipped) {
      // Opening the open page again ends a navigation that was still loading another one.
      if (pendingId !== undefined) {
        abandonPending();
        publish(settled);
      }
    } else if (
      event instanceof NavigationError ||
      (event instanceof NavigationCancel &&
        // The navigation that replaces this one publishes its own start.
        event.code !== NavigationCancellationCode.Redirect &&
        event.code !== NavigationCancellationCode.SupersededByNewNavigation)
    ) {
      if (event.id !== pendingId) {
        return;
      }
      abandonPending();
      const nothingOpen = settled.resolvedLocation === null || settled.status === "error";
      if (event instanceof NavigationError && nothingOpen) {
        settled = failedState(state.location, event.error);
        // The Angular Router went back to the address of no page. A reload has to find this one.
        if (!router.currentNavigation()?.extras.skipLocationChange) {
          browser.replaceState(event.url);
        }
      }
      publish(settled);
    }
  });
  inject(DestroyRef).onDestroy(() => {
    subscription.unsubscribe();
    abandonPending();
    listeners.clear();
    reloads.clear();
  });

  const revalidate = async (routeId?: RouteId): Promise<void> => {
    const open = state.matches[0];
    const active = open?.status === "error" ? undefined : open?.routeId;
    const target = routeId ?? active;
    // Pages load on opening, so only the open one has data to replace.
    if (!target || target !== active || (!routeId && state.pendingMatches.length > 0)) {
      return;
    }
    const registered = reloads.get(target);
    if (!registered) {
      throw new Error(`The "${target}" page has not registered a reload with the router.`);
    }
    await Promise.all([...registered].map((reload) => reload()));
  };

  const uiRouter = {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate: async (
      routeId,
      _context,
      options = {},
      requested = locationForRoute(routeId, basePath),
    ) => {
      const writesHistory = options.history === "push" || options.history === "replace";
      await router.navigateByUrl(formatLocation(relative(requested)), {
        replaceUrl: options.history === "replace",
        skipLocationChange: !writesHistory,
      });
      if (options.revalidate) {
        await revalidate(routeId);
      }
    },
  } satisfies UiRouter;

  return {
    ...uiRouter,

    /** ApplicationContext.navigateAndWait, or replace. Logs a failure and rejects with it. */
    async open(
      routeId: RouteId,
      options?: ApplicationNavigationOptions,
      mode: "navigate" | "replace" = "navigate",
    ): Promise<void> {
      try {
        await navigation[mode](routeId, keepWorkboardPath(routeId, options, state.matches[0]));
      } catch (error) {
        console.error("[openclaw] route navigation failed", error);
        throw error;
      }
    },

    /** Reloads the data of the open page, through the callback the page registered. */
    revalidate,

    /** Call it from a page whose data ui/src may ask to reload. */
    onRevalidate(routeId: RouteId, reload: () => unknown): () => void {
      const registered = reloads.get(routeId) ?? new Set<() => unknown>();
      reloads.set(routeId, registered.add(reload));
      return () => {
        registered.delete(reload);
        if (registered.size === 0 && reloads.get(routeId) === registered) {
          reloads.delete(routeId);
        }
      };
    },

    /** Loads the page chunk of a route without opening it. */
    async preload(routeId: RouteId): Promise<void> {
      const route = findRoute(router.config, routeId);
      if (!route) {
        throw new Error(`Unknown route id "${routeId}".`);
      }
      await route.loadComponent?.();
    },

    /** Lets a native host take over navigations made after the first one. Null stops it. */
    interceptWith(handler: ((location: RouteLocation) => boolean) | null): void {
      intercept = handler ?? undefined;
    },
  };
}

function pendingMatch(routeId: RouteId, location: RouteLocation): RouteMatch {
  return {
    id: routeId,
    routeId,
    location,
    deps: "",
    status: "pending",
    isFetching: "loader",
    updatedAt: 0,
    fetchCount: 0,
    abortController: new AbortController(),
    cause: "navigation",
    preload: false,
    invalid: false,
  };
}

function settledMatch(
  routeId: RouteId,
  location: RouteLocation,
  previous?: ApplicationRouterState,
): RouteMatch {
  const active = previous?.matches[0];
  if (active?.routeId === routeId && active.status !== "error") {
    return active.location === location ? active : { ...active, location };
  }
  const pending = previous?.pendingMatches[0];
  return {
    ...(pending?.routeId === routeId ? pending : pendingMatch(routeId, location)),
    location,
    status: "success",
    isFetching: false,
    updatedAt: Date.now(),
    fetchCount: 1,
  };
}

/** Workboard addresses its board in the path, which a change of search or hash alone keeps. */
function keepWorkboardPath(
  routeId: RouteId,
  options: ApplicationNavigationOptions | undefined,
  active: RouteMatch | undefined,
): ApplicationNavigationOptions | undefined {
  return routeId === "workboard" &&
    active?.routeId === "workboard" &&
    options?.pathname === undefined &&
    (options?.search !== undefined || options?.hash !== undefined)
    ? { ...options, pathname: active.location.pathname }
    : options;
}

/** Approval, question and focus documents have no application route id either. */
function opensNotFound(router: Router): boolean {
  let route = router.routerState.snapshot.root;
  while (route.firstChild) {
    route = route.firstChild;
  }
  return route.data["routeId"] === "not-found";
}

function findRoute(routes: Routes, routeId: RouteId): Route | undefined {
  for (const route of routes) {
    const found =
      route.data?.["routeId"] === routeId
        ? route
        : route.children && findRoute(route.children, routeId);
    if (found) {
      return found;
    }
  }
  return undefined;
}
