import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { SessionsResolveResult } from "@openclaw/gateway-protocol";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createSessionRouteContext } from "@ui/pages/chat/route-resolution.test-support.ts";
import { vi, type Mock } from "vitest";
import {
  createPageInjector,
  gatewayClient,
  gatewayHello,
} from "../../../../core/adapters/testing/gateway-fixture";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../../../core/runtime/application-context.token";
import type { ForegroundChatPage } from "../../../../core/bootstrap/foreground-chat";
import type { ApplicationContextOwner } from "../../../../core/runtime/application-context";
import {
  ROUTE_PAGE,
  type RoutePage,
  type RoutePageSource,
} from "../../../../shell/outlet/route-page";
import { createChatRouteResolver } from "../chat-route-resolver";

type RouterState = ReturnType<ApplicationContext["router"]["getState"]>;
type Match = RouterState["matches"][number];
type Request = Mock<(method: string, params: unknown) => Promise<unknown>>;

/** The members that ui/src returns. Its test support has no generated declarations. */
type SessionRouteContext = {
  context: ApplicationContext;
  request: Request;
  publishGateway(patch: Partial<ApplicationGatewaySnapshot>): void;
};
export const createRouteContext = createSessionRouteContext as unknown as (
  resolution?: SessionsResolveResult | Error,
  cachedSessions?: GatewaySessionRow[],
  options?: { agentId?: string; mainKey?: string },
) => SessionRouteContext;

export const locationOf = (path: string): RouteLocation => {
  const { pathname, search, hash } = new URL(path, "http://route.test");
  return { pathname, search, hash };
};

const matchOf = (routeId: "chat" | "dashboard" | "activity", location: RouteLocation): Match => ({
  id: routeId,
  routeId,
  location,
  deps: "",
  status: "success",
  isFetching: false,
  updatedAt: 0,
  fetchCount: 1,
  abortController: new AbortController(),
  cause: "navigation",
  preload: false,
  invalid: false,
});

/** Test support only. A resolver on a page, a router and a Gateway that the test controls. */
export function createResolverFixture(
  path: string,
  options: {
    routeId?: "chat" | "dashboard";
    resolution?: SessionsResolveResult | Error;
    cachedSessions?: GatewaySessionRow[];
    phase?: ApplicationGatewaySnapshot["phase"];
    prepare?: (context: ApplicationContext) => void;
  } = {},
) {
  const { routeId = "chat", resolution, cachedSessions, phase = "connected" } = options;
  const { context, request, publishGateway } = createRouteContext(resolution, cachedSessions, {
    agentId: "main",
  });
  const connected = phase === "connected";
  Object.assign(context.gateway.snapshot, {
    // The session list asks for more when it connects. That is not what these tests are about.
    client: gatewayClient(async (method, parameters) => {
      if (method !== "sessions.resolve") {
        throw new Error(`Unexpected gateway request: ${method}`);
      }
      return await request(method, parameters);
    }),
    phase,
    hello: connected ? gatewayHello() : null,
    selfUser: connected ? { id: "reader" } : null,
  });

  const listeners = new Set<(state: RouterState) => void>();
  const start = locationOf(path);
  let state: RouterState = {
    location: start,
    resolvedLocation: start,
    status: "success",
    matches: [matchOf(routeId, start)],
    pendingMatches: [],
    cachedMatches: [],
  };
  const publishRouter = (patch: Partial<RouterState>) => {
    state = { ...state, ...patch };
    for (const listener of [...listeners]) {
      listener(state);
    }
  };
  Object.assign(context, {
    router: {
      getState: () => state,
      subscribe: (listener: (state: RouterState) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  });
  options.prepare?.(context);

  const page = {
    routeId: signal<string>(routeId),
    location: signal(start),
    presented: signal(true),
    connect: vi.fn<(source: RoutePageSource) => void>(),
  } satisfies RoutePage;
  const report = {
    resolved: vi.fn<ForegroundChatPage["resolved"]>(),
    failed: vi.fn<ForegroundChatPage["failed"]>(),
    close: vi.fn<ForegroundChatPage["close"]>(),
  };
  // SAFETY: the resolver uses nothing else of the owner.
  const owner = {
    context,
    foregroundChat: { openPage: () => report },
  } as unknown as ApplicationContextOwner;
  const injector = createPageInjector([
    { provide: ROUTE_PAGE, useValue: page },
    { provide: APPLICATION_CONTEXT, useValue: context },
    { provide: APPLICATION_CONTEXT_OWNER, useValue: owner },
  ]);
  const resolver = injector.runInContext(() => createChatRouteResolver());
  const source = page.connect.mock.calls[0]?.[0];
  if (!source) {
    throw new Error("The resolver did not connect to the outlet.");
  }
  TestBed.tick();

  return {
    context,
    request,
    publishGateway,
    page,
    report,
    resolver,
    source,
    injector,
    routerListeners: listeners,
    disconnect: () => publishGateway({ phase: "reconnecting", hello: null }),
    reconnect: () => publishGateway({ phase: "connected", hello: gatewayHello() }),
    /** Opens an address of the chat page, as the router and the outlet do one after the other. */
    open(target: string, face: "chat" | "dashboard" = routeId) {
      const location = locationOf(target);
      page.routeId.set(face);
      page.location.set(location);
      publishRouter({ location, matches: [matchOf(face, location)], pendingMatches: [] });
      TestBed.tick();
    },
    /** Opens another page. The outlet keeps this one, hidden. */
    openOther() {
      const location = locationOf("/activity");
      publishRouter({ location, matches: [matchOf("activity", location)], pendingMatches: [] });
      TestBed.tick();
    },
    /** Until nothing loads and the requests that follow are answered. */
    async settle() {
      await vi.waitFor(() => {
        TestBed.tick();
        if (resolver.loading()) {
          throw new Error("The route is still loading.");
        }
      });
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
    },
  };
}
