import type { RouteLocation } from "@openclaw/uirouter";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type {
  ApplicationContext,
  ApplicationGateway,
  ApplicationGatewaySnapshot,
} from "@ui/app/context.ts";
import { t } from "@ui/i18n/index.ts";
import { createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import type {
  PluginCatalogItem,
  PluginDiscoveryDetailResult,
  PluginListResult,
  PluginsInspectResult,
} from "@ui/lib/plugins/index.ts";
import { createApplicationGatewaySnapshot } from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { vi } from "vitest";

// Test support only: the fixtures of ui/src/pages/plugins/plugins-page.test-support.ts without Solid.

type RequestHandler = (
  method: string,
  params: unknown,
  options?: Parameters<GatewayBrowserClient["request"]>[2],
) => Promise<unknown>;

const PLUGINS_GATEWAY_HELLO = gatewayHelloForMethods([
  "config.set",
  "plugins.inspect",
  "plugins.install",
  "plugins.list",
  "plugins.reload",
  "plugins.setEnabled",
  "plugins.uninstall",
]);

type GatewayHarness = {
  gateway: ApplicationGateway;
  publishPlugins: () => void;
  emit: (
    client: GatewayBrowserClient | null,
    connected: boolean,
    overrides?: Partial<ApplicationGatewaySnapshot>,
  ) => ApplicationGatewaySnapshot;
};

type RuntimeConfigTestState = {
  connected?: boolean;
  configFormDirty: boolean;
  lastError: string | null;
  configSnapshot?: { sourceConfig: Record<string, unknown>; hash: string } | null;
};

export function createPlugin(overrides: Partial<PluginCatalogItem> = {}): PluginCatalogItem {
  return {
    id: "workboard",
    name: "Workboard",
    description: t("subtitles.workboard"),
    origin: "bundled",
    installed: true,
    enabled: false,
    state: "disabled",
    featured: true,
    order: 10,
    ...overrides,
  };
}

export function createResult(
  pluginOrPlugins: PluginCatalogItem | PluginCatalogItem[] = createPlugin(),
): PluginListResult {
  return {
    plugins: Array.isArray(pluginOrPlugins) ? pluginOrPlugins : [pluginOrPlugins],
    diagnostics: [],
    mutationAllowed: true,
  };
}

export function createDiscoveryDetail(plugin = createPlugin()): PluginDiscoveryDetailResult {
  return {
    plugin: {
      id: `catalog:${plugin.id}`,
      catalog: {
        name: plugin.name,
        family: "code-plugin",
        official: plugin.origin === "official",
        categories: [],
      },
      local: {
        pluginId: plugin.installed ? plugin.id : undefined,
        present: plugin.installed,
        installed: plugin.installed,
        enabled: plugin.enabled,
        state: plugin.state,
        action: plugin.installed ? "manage" : "install",
        install: plugin.install,
      },
    },
    detail: {
      origin: "clawhub",
      packageName: plugin.packageName ?? plugin.id,
      topics: [],
      configuration: [],
      mcpServers: [],
      skills: [],
      versions: [],
    },
  };
}

export function createInspectResult(
  overrides: Partial<PluginsInspectResult> = {},
): PluginsInspectResult {
  return {
    ok: true,
    reviewToken: "review-token-workboard",
    plugin: {
      id: "workboard",
      name: "Workboard",
      origin: "global",
      installed: true,
      enabled: false,
    },
    source: { kind: "npm", packageName: "workboard" },
    declared: {
      channels: [],
      providers: [],
      tools: [],
      contracts: [],
      hooks: [],
      mcpServers: [],
      cliCommands: [],
      cliBackends: [],
      skills: [],
      dangerousConfigFlags: [],
    },
    components: {
      mapped: [],
      skills: [],
      mcpServers: [],
      commands: [],
      hooks: [],
      lspServers: [],
      unavailable: { capabilities: [], mcpServers: [], lspServers: [] },
    },
    grants: {
      hooks: {
        allowPromptInjection: { effective: true },
        allowConversationAccess: { effective: false },
      },
    },
    ...overrides,
  };
}

export function createPluginsRouteLocation(url = "/settings/plugins"): RouteLocation {
  const parsed = new URL(url, "https://control.test");
  return {
    pathname: parsed.pathname,
    search: parsed.search,
    hash: parsed.hash,
  };
}

export function createClient(handler: RequestHandler) {
  const request = vi.fn(handler);
  const client = {
    request(
      method: string,
      params: unknown,
      ...options: [] | [Parameters<GatewayBrowserClient["request"]>[2]]
    ) {
      return request(method, params, ...options);
    },
    addEventListener: () => () => {},
  } as unknown as GatewayBrowserClient;
  return { client, request };
}

function createSnapshot(
  client: GatewayBrowserClient | null,
  connected: boolean,
): ApplicationGatewaySnapshot {
  return createApplicationGatewaySnapshot({
    client,
    phase: connected ? "connected" : "reconnecting",
    hello: PLUGINS_GATEWAY_HELLO,
    assistantAgentId: "main",
    sessionKey: "main",
  });
}

export function createPluginCapabilities(
  generation: number,
  methods: string[] = [],
): NonNullable<ApplicationGatewaySnapshot["pluginCapabilities"]> {
  return {
    ok: true,
    generation,
    descriptors: [],
    methods,
    controlUiTabs: [],
    controlUiWidgetKinds: [],
    pluginSurfaceUrls: {},
  };
}

export function createGateway(client: GatewayBrowserClient, connected = true): GatewayHarness {
  let snapshot = createSnapshot(client, connected);
  const listeners = new Set<(next: ApplicationGatewaySnapshot) => void>();
  const gateway = {
    get snapshot() {
      return snapshot;
    },
    connection: { gatewayUrl: "ws://localhost", token: "", password: "", bootstrapToken: "" },
    connectionRevision: 0,
    eventLog: [],
    eventLogRevision: 0,
    loadSelfProfile: async () => null,
    connect: () => undefined,
    defer: () => false,
    setSessionKey: () => undefined,
    start: () => undefined,
    stop: () => undefined,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeEventLog: () => () => undefined,
    subscribeEvents: () => () => undefined,
  } satisfies ApplicationGateway;
  return {
    gateway,
    publishPlugins() {
      snapshot = {
        ...snapshot,
        pluginCapabilities: createPluginCapabilities(
          (snapshot.pluginCapabilities?.generation ?? 0) + 1,
          snapshot.hello?.features?.methods ?? [],
        ),
      };
      for (const listener of listeners) {
        listener(snapshot);
      }
    },
    emit(nextClient, nextConnected, overrides = {}) {
      snapshot = { ...createSnapshot(nextClient, nextConnected), ...overrides };
      for (const listener of listeners) {
        listener(snapshot);
      }
      return snapshot;
    },
  };
}

type RuntimeConfigTestHarness = {
  runtimeConfig: {
    state: RuntimeConfigTestState;
    canSet: boolean;
    refresh: ApplicationContext["runtimeConfig"]["refresh"];
    ensureLoaded: ReturnType<typeof vi.fn<() => Promise<undefined>>>;
    ensureDisplayLoaded: ReturnType<typeof vi.fn<() => Promise<undefined>>>;
    ensureSchemaLoaded: ReturnType<typeof vi.fn<() => Promise<undefined>>>;
    refreshSchema: ReturnType<typeof vi.fn<() => Promise<undefined>>>;
    retry: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
    patch: ReturnType<
      typeof vi.fn<(options: { raw: Record<string, unknown>; note: string }) => Promise<boolean>>
    >;
    patchForm: ReturnType<typeof vi.fn<ApplicationContext["runtimeConfig"]["patchForm"]>>;
    removeFormValue: ReturnType<
      typeof vi.fn<ApplicationContext["runtimeConfig"]["removeFormValue"]>
    >;
    save: ReturnType<typeof vi.fn<ApplicationContext["runtimeConfig"]["save"]>>;
    flushFormChanges: ReturnType<
      typeof vi.fn<ApplicationContext["runtimeConfig"]["flushFormChanges"]>
    >;
    patchFromSnapshot: ApplicationContext["runtimeConfig"]["patchFromSnapshot"];
    runExternalMutation: ApplicationContext["runtimeConfig"]["runExternalMutation"];
    subscribe: (listener: (state: RuntimeConfigTestState) => void) => () => void;
  };
  notify: () => void;
};

export function createRuntimeConfigHarness(
  refreshConfig: ApplicationContext["runtimeConfig"]["refresh"],
  runtimeConfigState: RuntimeConfigTestState,
  getClient?: () => GatewayBrowserClient | null,
): RuntimeConfigTestHarness {
  const listeners = new Set<(state: RuntimeConfigTestState) => void>();
  const patch = vi.fn<
    (options: { raw: Record<string, unknown>; note: string }) => Promise<boolean>
  >(async () => true);
  const patchForm = vi.fn<(path: Array<string | number>, value: unknown) => void>();
  const removeFormValue = vi.fn<(path: Array<string | number>) => void>();
  const save = vi.fn(async () => true);
  const runtimeConfig = {
    state: Object.assign(runtimeConfigState, {
      ...createInitialConfigState(),
      ...runtimeConfigState,
    }),
    canSet: true,
    refresh: refreshConfig,
    ensureLoaded: vi.fn(async () => undefined),
    ensureDisplayLoaded: vi.fn(async () => undefined),
    ensureSchemaLoaded: vi.fn(async () => undefined),
    refreshSchema: vi.fn(async () => undefined),
    retry: vi.fn(async () => true),
    patch,
    patchForm,
    removeFormValue,
    save,
    flushFormChanges: vi.fn(async () => true),
    patchFromSnapshot: vi.fn(async (build) => {
      const config = runtimeConfigState.configSnapshot?.sourceConfig ?? {};
      const built = build(config);
      if ("error" in built) {
        runtimeConfigState.lastError = built.error;
        return false;
      }
      return patch(built.options);
    }),
    runExternalMutation: vi.fn(async (task) => {
      const client = getClient?.() ?? null;
      if (!client) {
        return {
          ok: false as const,
          reason: "unavailable" as const,
          error: "Configuration is unavailable; reconnect and try again.",
        };
      }
      try {
        const value = await task(client);
        try {
          await refreshConfig();
          return { ok: true as const, value, refresh: { ok: true as const } };
        } catch (error) {
          return {
            ok: true as const,
            value,
            refresh: {
              ok: false as const,
              error: error instanceof Error ? error.message : String(error),
            },
          };
        }
      } catch (error) {
        return {
          ok: false as const,
          reason: "error" as const,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }),
    subscribe(listener: (state: RuntimeConfigTestState) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    runtimeConfig,
    notify: () => {
      for (const listener of listeners) {
        listener(runtimeConfigState);
      }
    },
  };
}

export function createContext(
  gateway: ApplicationGateway,
  refreshConfig: ApplicationContext["runtimeConfig"]["refresh"] = vi.fn(async () => undefined),
  runtimeConfigState: RuntimeConfigTestState = {
    configFormDirty: false,
    lastError: null,
  },
  harness = createRuntimeConfigHarness(
    refreshConfig,
    runtimeConfigState,
    () => gateway.snapshot.client,
  ),
): ApplicationContext {
  const context = {
    gateway,
    overlays: {
      snapshot: { updateRunning: false, updateReconciliationPending: false },
      subscribe: vi.fn(() => () => {}),
    },
    basePath: "",
    resourceBasePath: "",
    router: {
      getState: () => ({
        location: createPluginsRouteLocation(),
        matches: [{ routeId: "plugin-settings" }],
        pendingMatches: [],
      }),
      subscribe: () => () => {},
    },
    runtimeConfig: harness.runtimeConfig,
    navigate: vi.fn(),
    replace: vi.fn(),
  } as unknown as ApplicationContext;
  return context;
}
