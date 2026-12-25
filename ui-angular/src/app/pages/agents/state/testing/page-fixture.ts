import {
  ApplicationRef,
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { createGatewayMetadataObserver } from "@ui/app/gateway-observers.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { createChannelCapability } from "@ui/lib/channels/index.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
// The config owner loads this on first use. A cold load would take longer than `settle()` waits.
import "@ui/lib/config/runtime-config-editor.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
  createNavigationPreferencesFixture,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { vi } from "vitest";

export type Handlers = Record<string, (params: unknown) => unknown>;

const DEFAULT_HANDLERS: Handlers = {
  "agents.list": () => ({
    defaultId: "main",
    mainKey: "main",
    scope: "per-sender",
    agents: [
      { id: "main", name: "Main" },
      { id: "writer", name: "Writer" },
    ],
  }),
  "agent.identity.get": (params) => ({ ...Object(params), name: "Main" }),
};

/**
 * Test support only. The gateway is a stand-in; agents, selection, config and channels are the
 * real ui/src owners on top of it. `handlers` can be changed while a test runs.
 */
export async function createPageFixture(
  options: {
    handlers?: Handlers;
    methods?: readonly string[];
    scopes?: readonly string[];
    path?: string;
    config?: Record<string, unknown>;
  } = {},
) {
  let config = options.config ?? {};
  let revision = 1;
  const handlers: Handlers = {
    ...DEFAULT_HANDLERS,
    "config.get": () => ({ config, hash: `hash-${revision}`, valid: true }),
    ...options.handlers,
  };
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    const handler = handlers[method];
    return handler ? handler(params) : {};
  });
  const newClient = () =>
    createTestGatewayClient((method, params) =>
      params === undefined ? request(method) : request(method, params),
    );
  const hello = gatewayHelloForMethods(
    ["agents.list", "config.get", "config.patch", "config.set", ...(options.methods ?? [])],
    options.scopes,
  );
  const source = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: newClient(),
      phase: "connected",
      hello,
      assistantAgentId: "main",
      sessionKey: "main",
    }),
  );
  const { gateway } = source;
  const metadata = createGatewayMetadataObserver((current) => current === gateway.snapshot);
  metadata.synchronize(createApplicationGatewaySnapshot(), gateway.snapshot);
  let previous = gateway.snapshot;
  gateway.subscribe((next) => {
    metadata.synchronize(previous, next);
    previous = next;
  });

  const agents = createAgentCapability(gateway);
  const settingsAgentSelection = createAgentSelectionCapability(
    gateway,
    agents,
    undefined,
    undefined,
    { requireConfiguredAgent: true },
  );
  const runtimeConfig = createRuntimeConfigCapability(gateway);
  const channels = createChannelCapability(gateway);
  const appInjector = TestBed.inject(EnvironmentInjector);
  const pages = new Set<EnvironmentInjector>();
  await agents.ensureList();
  settingsAgentSelection.set("main");

  const [pathname = "/", search = ""] = (options.path ?? "/").split("?");
  const locationState = (location: RouteLocation) => ({
    location,
    matches: [{ routeId: routeIdFromPath(location.pathname) }],
    pendingMatches: [],
  });
  let route = locationState({ pathname, search: search ? `?${search}` : "", hash: "" });
  const routeListeners = new Set<(state: typeof route) => void>();
  const visit = (path: string) => {
    const [nextPath = "/", nextSearch = ""] = path.split("?");
    route = locationState({
      pathname: nextPath,
      search: nextSearch ? `?${nextSearch}` : "",
      hash: "",
    });
    for (const listener of [...routeListeners]) {
      listener(route);
    }
  };
  const subscribe = () => () => {};
  const context = {
    basePath: "",
    resourceBasePath: "",
    router: {
      getState: () => route,
      subscribe: (listener: (state: typeof route) => void) => {
        routeListeners.add(listener);
        return () => routeListeners.delete(listener);
      },
      navigate: vi.fn(),
    },
    gateway,
    agents,
    agentIdentity: {
      get: (agentId: string) => ({ agentId }),
      entries: () => [],
      ensure: async () => {},
      invalidate: () => {},
      subscribe,
    },
    agentSelection: settingsAgentSelection,
    settingsAgentSelection,
    acquireChannels: () => channels,
    config: { current: { assistantIdentity: {} }, subscribe },
    runtimeConfig,
    sessions: { state: { result: null, modelOverrides: {} }, subscribe },
    overlays: {
      snapshot: { updateRunning: false, updateReconciliationPending: false },
      subscribe,
    },
    navigation: createNavigationPreferencesFixture(),
    theme: { settings: {}, subscribe, refresh: () => {} },
    navigate: vi.fn(),
    navigateAndWait: vi.fn(async () => {}),
    replace: vi.fn(),
  };

  return {
    // SAFETY: holds the members the four pages use; reading another one fails the test.
    context: context as unknown as ApplicationContext,
    navigate: context.navigate,
    replace: context.replace,
    gateway,
    channels,
    runtimeConfig,
    handlers,
    request,
    visit,
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    select(agentId: string | null): void {
      settingsAgentSelection.set(agentId);
    },
    setConfig(next: Record<string, unknown>): void {
      config = next;
      revision += 1;
    },
    publish(patch: Partial<ApplicationGatewaySnapshot>): void {
      source.publish({ ...gateway.snapshot, ...patch });
    },
    /** A reconnect to another gateway process: new client, new connection revision. */
    replaceClient(): void {
      Object.assign(gateway, { connectionRevision: gateway.connectionRevision + 1 });
      source.publish({ ...gateway.snapshot, client: newClient() });
    },
    publishEvent: (event: string, payload: unknown = {}) =>
      // SAFETY: only the discriminant and payload are read by the listeners.
      source.publishEvent({ type: "event", event, payload } as GatewayEventFrame),
    /** Runs a page factory with the lifetime of a routed page. */
    open<T>(create: () => T): { value: T; close: () => void } {
      const injector = createEnvironmentInjector([], appInjector);
      pages.add(injector);
      return {
        value: runInInjectionContext(injector, create),
        close: () => {
          pages.delete(injector);
          injector.destroy();
        },
      };
    },
    dispose(): void {
      for (const page of pages) {
        page.destroy();
      }
      pages.clear();
      channels.dispose();
      runtimeConfig.dispose();
      settingsAgentSelection.dispose();
      agents.dispose();
    },
  };
}

export type PageFixture = Awaited<ReturnType<typeof createPageFixture>>;

/** Lets promises settle and runs pending effects. */
export async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.inject(ApplicationRef).tick();
  }
}

export async function eventually(assert: () => void): Promise<void> {
  await vi.waitFor(async () => {
    TestBed.inject(ApplicationRef).tick();
    assert();
  });
}
