import { createRouter } from "@openclaw/uirouter";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { createApplicationGatewaySnapshot } from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";

/**
 * The parts of ui/src/pages/plugins/plugins-page.test-support.ts that a card needs. The original
 * file draws the plugins page with Solid.
 */
type RequestHandler = (
  method: string,
  params: unknown,
  options?: Parameters<GatewayBrowserClient["request"]>[2],
) => Promise<unknown>;

const HELLO = gatewayHelloForMethods([
  "config.set",
  "plugins.inspect",
  "plugins.install",
  "plugins.list",
  "plugins.reload",
  "plugins.setEnabled",
  "plugins.uninstall",
]);

export function createClient(handler: RequestHandler) {
  const request = vi.fn(handler);
  const client = { request, addEventListener: () => () => {} } as unknown as GatewayBrowserClient;
  return { client, request };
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

export function createGateway(initial: GatewayBrowserClient) {
  const connected = (client: GatewayBrowserClient | null, online: boolean) =>
    createApplicationGatewaySnapshot({
      client,
      phase: online ? "connected" : "reconnecting",
      hello: HELLO,
      assistantAgentId: "main",
      sessionKey: "main",
    });
  let snapshot = connected(initial, true);
  const listeners = new Set<(next: ApplicationGatewaySnapshot) => void>();
  const publish = (next: ApplicationGatewaySnapshot) => {
    snapshot = next;
    for (const listener of listeners) {
      listener(snapshot);
    }
  };
  const gateway = {
    get snapshot() {
      return snapshot;
    },
    connection: {
      gatewayUrl: window.location.origin.replace(/^http/u, "ws"),
      token: "",
      password: "",
      bootstrapToken: "",
    },
    connectionRevision: 0,
    connect: vi.fn(),
    subscribe(listener: (next: ApplicationGatewaySnapshot) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeEvents: () => () => undefined,
  } as unknown as ApplicationGateway;
  return {
    gateway,
    publishPlugins: () =>
      publish({
        ...snapshot,
        pluginCapabilities: createPluginCapabilities(
          (snapshot.pluginCapabilities?.generation ?? 0) + 1,
          snapshot.hello?.features?.methods ?? [],
        ),
      }),
    emit: (
      client: GatewayBrowserClient | null,
      online: boolean,
      overrides: Partial<ApplicationGatewaySnapshot> = {},
    ) => publish({ ...connected(client, online), ...overrides }),
  };
}

export function createContext(gateway: ApplicationGateway): ApplicationContext {
  const runExternalMutation = async (task: (client: GatewayBrowserClient) => Promise<unknown>) => {
    const { client } = gateway.snapshot;
    if (!client) {
      return { ok: false, reason: "unavailable", error: "Configuration is unavailable" };
    }
    try {
      return { ok: true, value: await task(client), refresh: { ok: true } };
    } catch (error) {
      return { ok: false, reason: "error", error: String(error) };
    }
  };
  return {
    gateway,
    runtimeConfig: { runExternalMutation },
    basePath: "",
    resourceBasePath: "",
    router: createRouter({ routes: [] }),
    navigate: vi.fn(),
    replace: vi.fn(),
  } as unknown as ApplicationContext;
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

type IconRequest = { readonly key: string; readonly signal?: AbortSignal | null };
type IconHandler = (request: IconRequest) => Promise<string | null>;

/** Answers the requests for pictures. A handler returns the address that the picture gets. */
export function stubIcons() {
  const catalog = vi.fn<IconHandler>(async () => null);
  const plugin = vi.fn<IconHandler>(async () => null);
  const addresses = new WeakMap<Blob, string>();
  const revoked = vi.fn();
  const nativeFetch = globalThis.fetch;
  const create = URL.createObjectURL;
  const revoke = URL.revokeObjectURL;
  URL.createObjectURL = (blob: Blob) => addresses.get(blob) ?? "blob:unknown";
  URL.revokeObjectURL = revoked;
  globalThis.fetch = (async (target: RequestInfo | URL, init?: RequestInit) => {
    const { pathname, search } = new URL(String(target), window.location.href);
    const handler = pathname.includes("/catalog-icon")
      ? catalog
      : pathname.includes("/plugin-icon")
        ? plugin
        : undefined;
    if (!handler) {
      throw new Error("Unexpected address: " + pathname);
    }
    const address = await handler({
      key: decodeURIComponent(pathname.split("-icon/")[1] ?? "") + search,
      signal: init?.signal,
    });
    if (!address) {
      return new Response(null, { status: 404 });
    }
    const blob = new Blob(["icon"], { type: "image/png" });
    addresses.set(blob, address);
    return {
      ok: true,
      status: 200,
      bodyUsed: false,
      body: null,
      headers: new Headers({ "content-type": "image/png" }),
      blob: async () => blob,
    } as unknown as Response;
  }) as typeof fetch;
  onTestFinished(() => {
    globalThis.fetch = nativeFetch;
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
  });
  return { catalog, plugin, revoked };
}
