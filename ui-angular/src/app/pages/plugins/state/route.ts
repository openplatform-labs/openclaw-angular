import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import type { PluginListResult } from "@ui/lib/plugins/index.ts";
import { pluginsRouteLocation, type PluginsRouteData } from "@ui/pages/plugins/route-data.ts";

/** Discovery filters change without loading the route again. */
export function pluginsRouteKey(location: RouteLocation): string {
  const { pathname, search, hash } = pluginsRouteLocation(location);
  const params = new URLSearchParams(search);
  for (const filter of ["category", "intent", "capabilities"]) {
    params.delete(filter);
  }
  return `${pathname}\u0000${params}\u0000${hash}`;
}

/** Route data with the installed plugins already being read. Abort `signal` when it is replaced. */
export function loadPluginsRouteData(
  { gateway }: Pick<ApplicationContext, "gateway">,
  location: RouteLocation,
  signal: AbortSignal,
): PluginsRouteData {
  const data: PluginsRouteData = { location: pluginsRouteLocation(location) };
  const snapshot = gateway.snapshot;
  if (
    !signal.aborted &&
    snapshot.phase === "connected" &&
    snapshot.client &&
    hasOperatorReadAccess(snapshot.hello?.auth ?? null)
  ) {
    data.inventory = {
      gateway,
      gatewaySnapshot: { ...snapshot },
      generation: snapshot.pluginCapabilities?.generation,
      signal,
      result: snapshot.client.request<PluginListResult>("plugins.list", {}, { signal }).then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      ),
    };
  }
  return data;
}
