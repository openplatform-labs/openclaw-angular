import { inject } from "@angular/core";
import { Router } from "@angular/router";
import { locationForRoute, routeIdFromPath, sameRouteLocation } from "@ui/app-route-paths.ts";
import {
  createInitialApplicationLocationResolver,
  createPluginLanding,
  isResolvedDefaultLanding,
  normalizeInitialApplicationLocation,
  resolveInitialApplicationLocation,
} from "@ui/app/bootstrap-location.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { createStartupLifecycle, StartupStep } from "@ui/app/startup-lifecycle.ts";
import { landDueMemberOnNewSession } from "@ui/lib/openclaw-id/member-welcome.ts";
import { parseAgentSessionKey } from "@ui/lib/sessions/session-key.ts";
import {
  isDefaultChatLanding,
  startModelSetupFirstRunRedirectAfterLocation,
} from "@ui/pages/model-setup/first-run.ts";
import type { ApplicationRuntime } from "../runtime/application-runtime";
import { createStartupHistory } from "./startup-history";

export type StartupLanding = ReturnType<typeof createStartupLanding>;

/**
 * Decides which page the first navigation opens: the last session, the model setup of a new
 * gateway, the page of a plugin that asks for the landing, or a new session for a welcomed member.
 * An address that names a page keeps it.
 */
export function createStartupLanding(options: {
  runtime: Pick<
    ApplicationRuntime,
    "startup" | "startsApplicationRouter" | "basePath" | "gateway" | "agents" | "config"
  >;
  lifecycle: ReturnType<typeof createStartupLifecycle>;
  replace: ApplicationContext["replace"];
}) {
  const { runtime, lifecycle, replace } = options;
  const { startup, startsApplicationRouter, basePath, gateway, agents, config } = runtime;
  const { applicationLocation, settings } = startup;
  const { signal } = lifecycle;
  const router = inject(Router);
  const history = createStartupHistory(startup.history);

  const opensDefault =
    startsApplicationRouter && isDefaultChatLanding(applicationLocation, basePath);
  const savedSession = parseAgentSessionKey(settings.sessionKey);
  // Without a saved session only the gateway can tell which page comes first.
  const waitsForGateway = opensDefault && !savedSession;
  const setup = Promise.withResolvers<void>();
  const resolveLocation = createInitialApplicationLocationResolver({
    fallback: applicationLocation,
    signal,
    resolve: () =>
      startsApplicationRouter
        ? resolveInitialApplicationLocation({
            location: applicationLocation,
            basePath,
            sessionKey: settings.sessionKey,
            gateway,
            agentsList: () => agents.state.agentsList,
            ensureAgentsList: () => agents.ensureList(),
            selectedAgentId: settings.selectedAgentId,
            signal,
          })
        : Promise.resolve(applicationLocation),
  });
  const routingLocation =
    opensDefault && savedSession
      ? normalizeInitialApplicationLocation(
          applicationLocation,
          basePath,
          settings.sessionKey,
          savedSession.agentId,
        )
      : applicationLocation;
  const pluginLanding =
    opensDefault && !startup.startupLocationChanged
      ? createPluginLanding({
          startup: applicationLocation,
          history,
          basePath,
          initialRoutingLocation: routingLocation,
          setupDecision: setup.promise,
          resolveInitialLocation: resolveLocation,
          signal,
          replace,
        })
      : undefined;
  const isHomeLanding = async () =>
    opensDefault && (await isResolvedDefaultLanding(resolveLocation(), history, basePath));

  const redirectNewGateway = (context: ApplicationContext) =>
    startModelSetupFirstRunRedirectAfterLocation({
      context,
      enabled: opensDefault,
      history,
      initialLocationReady: opensDefault ? Promise.resolve(routingLocation) : resolveLocation(),
      onInitialDecision: setup.resolve,
      ...(waitsForGateway
        ? {
            redirect: () =>
              history.replace({
                ...locationForRoute("model-providers", basePath),
                search: "?firstRun=1",
              }),
          }
        : {}),
    });

  const restoreSession = (context: ApplicationContext) =>
    startModelSetupFirstRunRedirectAfterLocation({
      context,
      enabled: false,
      history,
      initialLocationReady: resolveLocation(),
      installLocation: async (location) => {
        const routeId = routeIdFromPath(location.pathname, basePath);
        if (routeId) {
          await context.router.navigate(routeId, context, { history: "replace" }, location);
        } else {
          history.replace(location);
        }
      },
      shouldInstallLocation: () =>
        savedSession
          ? sameRouteLocation(history.location(), routingLocation)
          : isDefaultChatLanding(history.location(), basePath),
    });

  const welcomeMember: StartupStep = () => {
    let stopLanding: (() => void) | undefined;
    const start = () => {
      if (!stopLanding && startsApplicationRouter && config.current.openclawIdEnabled) {
        stopLanding = landDueMemberOnNewSession(gateway, {
          isDefaultLanding: isHomeLanding,
          openNewSession: () => replace("new-session"),
        });
      }
    };
    const stopConfig = config.subscribe(start);
    start();
    return () => {
      stopConfig();
      stopLanding?.();
    };
  };

  return {
    /** For the plugin runtime: a plugin may put its page where the home page would open. */
    offerPluginPage: pluginLanding?.offer,
    /** Any other navigation keeps a plugin from taking the landing later. */
    cancelPluginPage: () => pluginLanding?.cancel(),
    /** True while the reader is on the page that opened without an address. */
    isHomeLanding,
    welcomeMember,
    /**
     * The last startup steps. They start the Angular Router, so the application must be configured
     * with withDisabledInitialNavigation(). Otherwise the router opens the home page first and
     * these steps correct it afterwards.
     */
    async open(context: ApplicationContext): Promise<void> {
      if (!startsApplicationRouter) {
        router.initialNavigation();
        return;
      }
      try {
        const redirected = redirectNewGateway(context);
        lifecycle.trackDisposer(redirected, () => undefined);
        await redirected;
        if (waitsForGateway) {
          await setup.promise;
        }
      } catch (error) {
        if (!signal.aborted) {
          console.error("[openclaw] the opening page could not be resolved", error);
        }
      }
      if (signal.aborted) {
        return;
      }
      router.initialNavigation();
      if (opensDefault) {
        lifecycle.trackDisposer(restoreSession(context), (error) => {
          console.error("[openclaw] initial session location failed", error);
        });
      }
    },
  };
}
