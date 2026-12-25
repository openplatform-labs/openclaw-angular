/**
 * Replaces ui/src/app-routes.ts, which builds the Solid router from every Solid page. Neutral
 * modules read only the route table from it. The Angular routes are in src/app/app.routes.ts.
 */
export {
  APP_ROUTE_IDS,
  isRouteId,
  locationForRoute,
  routeIdFromPath,
  type RouteId,
} from "@ui/app-route-paths.ts";
