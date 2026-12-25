import type { Type } from "@angular/core";

/**
 * What the view of a session's dashboard takes: the element `openclaw-plugin-session-dashboard` of
 * ui/src. Inputs `session`, `client`, `connected`, `canMutate`, `canGrant` and `presented`.
 */
export type PluginDashboardLoader = () => Promise<Type<unknown>>;

let loader: PluginDashboardLoader | undefined;

/**
 * Whoever owns the board calls this once, before a plugin asks for it. Until then
 * `host.components.mountDashboard()` fails, and the plugin host reports that.
 */
export function registerPluginDashboard(load: PluginDashboardLoader): () => void {
  loader = load;
  return () => {
    if (loader === load) {
      loader = undefined;
    }
  };
}

export function loadPluginDashboard(): Promise<Type<unknown>> {
  return loader
    ? loader()
    : Promise.reject(new Error("The session dashboard is not available to plugins here."));
}
