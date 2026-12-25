import { DestroyRef, inject, InjectionToken } from "@angular/core";
import { NavigationEnd, NavigationStart, Router } from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import { routeIdFromPath, type RouteId } from "@ui/app-route-paths.ts";
import { createApplicationNavigationPreferences } from "@ui/app/bootstrap-navigation-preferences.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationOverlays } from "@ui/app/overlays-types.ts";
import type { ChannelCapability, createChannelCapability } from "@ui/lib/channels/index.ts";
import { NavigationService } from "../../../core/routing/navigation.service";
import { parseLocation, stripBasePath } from "../../../core/routing/route-location";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { injectAppLifetime } from "./app-lifetime";

type UpdateSnapshot = Pick<
  ApplicationOverlays["snapshot"],
  "updateRunning" | "updateReconciliationPending"
>;

export type UpdateObserver = {
  readonly snapshot: UpdateSnapshot;
  subscribe(listener: () => void): () => void;
};

/**
 * The shell's update owner. Null until the shell provides it: a gateway update started by another
 * client then does not block config edits here.
 */
export const APPLICATION_UPDATES = new InjectionToken<UpdateObserver | null>(
  "APPLICATION_UPDATES",
  { providedIn: "root", factory: () => null },
);

const NO_UPDATE_OWNER: UpdateObserver = {
  snapshot: { updateRunning: false, updateReconciliationPending: false },
  subscribe: () => () => {},
};

/** One channel owner for all settings pages, so unsaved edits survive leaving a page. */
export const ACQUIRE_CHANNELS = new InjectionToken<ApplicationContext["acquireChannels"]>(
  "ACQUIRE_CHANNELS",
  {
    providedIn: "root",
    factory: () => {
      const { gateway, signal } = inject(APPLICATION_RUNTIME);
      const destroyRef = inject(DestroyRef);
      const appLifetime = injectAppLifetime();
      let channels: ChannelCapability | undefined;
      return (create: typeof createChannelCapability) => {
        signal.throwIfAborted();
        if (!channels) {
          const owner = appLifetime(() => create(gateway));
          channels = owner;
          destroyRef.onDestroy(() => owner.dispose());
        }
        return channels;
      };
    },
  },
);

type PageRouterState = {
  location: RouteLocation;
  matches: { routeId: RouteId | null }[];
  pendingMatches: { routeId: RouteId | null }[];
};

/** The part of the ui/src router that the settings pages read, on top of the Angular Router. */
function createPageRouter(router: Router, navigation: NavigationService) {
  const { basePath } = navigation;
  const absolute = (location: RouteLocation): RouteLocation => ({
    ...location,
    pathname: `${basePath}${location.pathname}`,
  });
  const match = (location: RouteLocation) => ({
    routeId: routeIdFromPath(stripBasePath(location.pathname, basePath)),
  });
  const settledLocation = navigation.location();
  let state: PageRouterState = {
    location: absolute(settledLocation),
    matches: [match(settledLocation)],
    pendingMatches: [],
  };
  const listeners = new Set<(state: PageRouterState) => void>();
  const publish = (next: PageRouterState) => {
    state = next;
    for (const listener of [...listeners]) {
      listener(state);
    }
  };
  const subscription = router.events.subscribe((event) => {
    if (event instanceof NavigationStart) {
      publish({ ...state, pendingMatches: [match(parseLocation(event.url))] });
    } else if (event instanceof NavigationEnd) {
      const settled = navigation.location();
      const location = absolute(settled);
      const unchanged =
        location.pathname === state.location.pathname &&
        location.search === state.location.search &&
        location.hash === state.location.hash;
      publish({
        location: unchanged ? state.location : location,
        matches: [match(settled)],
        pendingMatches: [],
      });
    } else if (state.pendingMatches.length > 0 && !router.currentNavigation()) {
      publish({ ...state, pendingMatches: [] });
    }
  });
  inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  return {
    getState: () => state,
    subscribe: (listener: (state: PageRouterState) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate: (routeId: RouteId) => navigation.navigate(routeId),
  };
}

/**
 * ApplicationContext for the agents, channels, plugins and model-provider pages. The ui/src modules
 * are typed against the whole context. A member that this application does not provide yet throws
 * by name instead of reading as undefined.
 */
export function injectPageContext(): ApplicationContext {
  const runtime = inject(APPLICATION_RUNTIME);
  const navigation = inject(NavigationService);
  const { preferences } = runtime;
  const context = {
    basePath: runtime.basePath,
    resourceBasePath: runtime.resourceBasePath,
    lifecycleAbortSignal: runtime.signal,
    router: createPageRouter(inject(Router), navigation),
    gateway: runtime.gateway,
    connectionBootstrap: runtime.connectionBootstrap,
    agents: runtime.agents,
    agentIdentity: runtime.agentIdentity,
    agentSelection: runtime.agentSelection,
    settingsAgentSelection: runtime.settingsAgentSelection,
    acquireChannels: inject(ACQUIRE_CHANNELS),
    config: runtime.config,
    runtimeConfig: runtime.runtimeConfig,
    sessions: runtime.sessions,
    overlays: inject(APPLICATION_UPDATES) ?? NO_UPDATE_OWNER,
    navigation: createApplicationNavigationPreferences(preferences),
    theme: {
      get settings() {
        return preferences.settings;
      },
      subscribe: preferences.subscribe,
      // The preference store publishes every patch itself.
      refresh: () => {},
    },
    navigate: (routeId: RouteId, options?: Parameters<NavigationService["navigate"]>[1]) =>
      void navigation.navigate(routeId, options),
    navigateAndWait: async (
      routeId: RouteId,
      options?: Parameters<NavigationService["navigate"]>[1],
    ) => {
      await navigation.navigate(routeId, options);
    },
    replace: (routeId: RouteId, options?: Parameters<NavigationService["replace"]>[1]) =>
      void navigation.replace(routeId, options),
  };
  const guarded = new Proxy(context, {
    get(target, key, receiver) {
      if (typeof key === "string" && !(key in target) && !OPTIONAL_MEMBERS.has(key)) {
        throw new Error(`The settings pages do not provide ApplicationContext.${key}.`);
      }
      return Reflect.get(target, key, receiver);
    },
  });
  // SAFETY: the proxy above rejects every required member this context does not have.
  return guarded as unknown as ApplicationContext;
}

/** Members that ApplicationContext declares optional, plus names probed by promises and tests. */
const OPTIONAL_MEMBERS: ReadonlySet<string> = new Set([
  "routeOutlet",
  "offlineSessionDefaults",
  "guestWelcome",
  "nativeConversation",
  "then",
  "toJSON",
  "asymmetricMatch",
]);

/** Calls back with the settled location, base path included, now and whenever it changes on `routeId`. */
export function watchPageRoute(
  context: ApplicationContext,
  routeId: RouteId,
  onLocation: (location: RouteLocation) => void,
): void {
  let seen: RouteLocation | undefined;
  const check = () => {
    const { location, matches } = context.router.getState();
    if (location === seen || matches[0]?.routeId !== routeId) {
      return;
    }
    seen = location;
    onLocation(location);
  };
  const stop = context.router.subscribe(check);
  inject(DestroyRef).onDestroy(() => stop());
  check();
}
