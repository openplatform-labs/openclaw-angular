import type { RouteMatch } from "@openclaw/uirouter";

/**
 * Replaces ui/src/app/router-outlet-presentation.ts for the ui/src modules that read which page is
 * on screen. The presentation itself is in route-outlet.component.ts.
 */
export function selectRenderedRouteMatch<TRouteId extends string, TModule, TData>(
  active: RouteMatch<TRouteId, TModule, TData> | undefined,
  pending: RouteMatch<TRouteId, TModule, TData> | undefined,
): RouteMatch<TRouteId, TModule, TData> | undefined {
  const waitsForCode =
    pending?.status === "pending" && pending.module === undefined && pending.error === undefined;
  return waitsForCode && active ? active : (pending ?? active);
}
