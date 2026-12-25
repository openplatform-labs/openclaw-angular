import { inject } from "@angular/core";
import { Router } from "@angular/router";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { SessionArchivedFilter } from "@ui/lib/sessions/index.ts";
import { buildSessionsListQuery, sessionRouteOptions } from "@ui/pages/sessions/list-query.ts";
import { NavigationService } from "../../../core/routing/navigation.service";
import { parseLocation, type RouteLocation } from "../../../core/routing/route-location";

export type SessionsRouteData = {
  linkedSessionKey: string | null;
  statusFilter: SessionArchivedFilter;
  deviceFilter?: string;
};

/** Route data is applied again whenever this key changes. */
export function sessionsRouteKey(location: RouteLocation, scopeId: string | null): string {
  const options = sessionRouteOptions(location);
  return JSON.stringify([
    options.linkedSessionKey,
    options.statusFilter,
    options.deviceFilter ?? "",
    scopeId ?? "all",
  ]);
}

/** Starts the list request for a location before the page exists, for a preload or resolver. */
export function preloadSessionsRoute(
  context: Pick<ApplicationContext, "agentSelection" | "sessions">,
  location: RouteLocation,
): SessionsRouteData {
  const options = sessionRouteOptions(location);
  void context.sessions.refreshList(
    buildSessionsListQuery(
      context.agentSelection.state.scopeId,
      {
        statusFilter: options.statusFilter,
        deviceFilter: options.deviceFilter,
        includeGlobal: true,
        includeUnknown: Boolean(options.linkedSessionKey),
      },
      options.linkedSessionKey,
    ),
  );
  return options;
}

/**
 * The location being opened. Pages are created before the navigation ends, while
 * NavigationService still reports the previous location.
 */
export function openingLocation(): RouteLocation {
  const router = inject(Router);
  const target = router.currentNavigation()?.finalUrl;
  return target ? parseLocation(router.serializeUrl(target)) : inject(NavigationService).location();
}
