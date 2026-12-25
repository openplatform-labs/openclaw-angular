import { InjectionToken, type Signal } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import { isSessionRouteId } from "@ui/app-route-paths.ts";
import { workboardRouteLocation } from "@ui/pages/workboard/route-location.ts";

export type RoutePageStatus =
  /** Data for `location()` is on its way. */
  | { readonly kind: "pending" }
  /** `retain`: the page shows a session and may stay mounted, hidden, after it is left. */
  | { readonly kind: "ready"; readonly retain?: boolean }
  /** `location()` names nothing: the shell opens something better, and the page says so until then. */
  | { readonly kind: "not-found" }
  | { readonly kind: "error"; readonly error: unknown };

export type RoutePageSource = {
  /** Derive it from `RoutePage.location()`, so that it is never ready for the previous address. */
  readonly status: Signal<RoutePageStatus>;
  /** Loads the page's data again. Without it a retry builds the page anew. */
  readonly reload?: () => unknown;
};

/**
 * What the outlet tells a page about itself, and what the page tells the outlet. A page that calls
 * nothing counts as ready. Chat and Dashboard have to connect: the outlet hides them until their
 * session is there, and keeps them only while they show one.
 */
export type RoutePage = {
  /** `data.routeId` of the route. */
  readonly routeId: Signal<string>;
  /**
   * Address of this page, base path included. A page that was left keeps its last one, unlike
   * ActivatedRoute, which a page that comes back does not get anew.
   */
  readonly location: Signal<RouteLocation>;
  /** False while the page is mounted but hidden. */
  readonly presented: Signal<boolean>;
  /** Call it from the constructor. */
  connect(source: RoutePageSource): void;
};

export const ROUTE_PAGE = new InjectionToken<RoutePage>("RoutePage");

export type RoutePagePolicy = {
  /** Routes with the same key can go on in the same mounted page. */
  readonly key: string;
  /** Stays mounted while it is ready with `retain`, and is hidden until it is ready. */
  readonly retain: boolean;
  /** This page stays on screen until the new one is ready. */
  readonly keepsVisible: string | undefined;
};

/** `retainOnNavigate` and `renderOwnerKey` of the ui/src pages that declare them. */
export function routePagePolicy(routeId: string): RoutePagePolicy {
  return isSessionRouteId(routeId)
    ? {
        key: "chat-page",
        retain: true,
        keepsVisible: routeId === "chat" ? "new-session" : undefined,
      }
    : { key: routeId, retain: false, keepsVisible: undefined };
}

/** MCP apps in a page are shut down before the page moves on to other contents. */
export function routePageContents(routeId: string, location: RouteLocation): string {
  return routeId === "workboard" ? workboardRouteLocation(location).pathname : "";
}
