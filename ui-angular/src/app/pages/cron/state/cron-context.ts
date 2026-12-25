import { DestroyRef, inject, InjectionToken } from "@angular/core";
import { NavigationEnd, Router } from "@angular/router";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext, ApplicationNavigationOptions } from "@ui/app/context.ts";
import { createChannelCapability, type ChannelCapability } from "@ui/lib/channels/index.ts";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { NavigationService } from "../../../core/routing/navigation.service";
import { ACQUIRE_CHANNELS } from "../../agents/state/page-context";
import { AUTOMATION_RESULT_READER, type AutomationResultReader } from "./result-reader.token";

/** Channel accounts and labels, shared by every page that asks for them. */
export const CRON_CHANNELS = new InjectionToken<() => ChannelCapability>("CRON_CHANNELS", {
  providedIn: "root",
  factory: () => {
    const acquireChannels = inject(ACQUIRE_CHANNELS);
    return () => acquireChannels(createChannelCapability);
  },
});

/** The part of ApplicationContext that the automations page uses. */
export type CronContext = Pick<
  ApplicationContext,
  "basePath" | "gateway" | "agents" | "agentSelection" | "runtimeConfig" | "sessions"
> & {
  readonly channels: () => ChannelCapability;
  readonly resultReader: AutomationResultReader | null;
  navigate(this: void, routeId: RouteId, options?: ApplicationNavigationOptions): void;
  replace(this: void, routeId: RouteId, options?: ApplicationNavigationOptions): void;
  /** Runs once the router has settled on another location. */
  onLocationChange(this: void, listener: () => void): () => void;
};

export function injectCronContext(): CronContext {
  const runtime = inject(APPLICATION_RUNTIME);
  const navigation = inject(NavigationService);
  const router = inject(Router);
  return {
    basePath: runtime.basePath,
    gateway: runtime.gateway,
    agents: runtime.agents,
    agentSelection: runtime.agentSelection,
    runtimeConfig: runtime.runtimeConfig,
    sessions: runtime.sessions,
    channels: inject(CRON_CHANNELS),
    resultReader: inject(AUTOMATION_RESULT_READER),
    navigate: (routeId, options) => void navigation.navigate(routeId, options),
    replace: (routeId, options) => void navigation.replace(routeId, options),
    onLocationChange: (listener) => {
      let settled = navigation.location();
      const subscription = router.events.subscribe((event) => {
        const next = navigation.location();
        if (event instanceof NavigationEnd && next !== settled) {
          settled = next;
          listener();
        }
      });
      return () => subscription.unsubscribe();
    },
  };
}

/**
 * The ui/src cron modules are typed against the whole context but read only the gateway, agent
 * selection, runtime config and sessions. Anything else fails here instead of reading undefined.
 */
export function asApplicationContext(context: CronContext): ApplicationContext {
  const guarded = new Proxy(context, {
    get(target, key, receiver) {
      if (typeof key === "string" && !(key in target)) {
        throw new Error(`The automations page does not provide ApplicationContext.${key}.`);
      }
      return Reflect.get(target, key, receiver);
    },
  });
  // SAFETY: the proxy above rejects every member this context does not have.
  return guarded as unknown as ApplicationContext;
}
