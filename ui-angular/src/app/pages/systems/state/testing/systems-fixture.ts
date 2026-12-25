import { type Provider, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type {
  EnvironmentSummary,
  SystemInfoResult,
  SystemsHistoryResult,
} from "@openclaw/gateway-protocol";
import { expect, vi } from "vitest";
import type { GatewayEventListener } from "@ui/api/gateway.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import type { NodeListNode } from "@openclaw-src/shared/node-list-types.ts";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { SystemsStore } from "../systems.store";

export const GIB = 1024 ** 3;
export const SYSTEMS_METHODS = [
  "environments.list",
  "node.list",
  "system.info",
  "systems.history",
  "desktop.observe",
  "config.get",
  "config.patch",
];

export function environment(
  id: string,
  type: EnvironmentSummary["type"],
  label: string,
  fields: Partial<EnvironmentSummary> = {},
): EnvironmentSummary {
  return { id, type, label, status: "available", ...fields };
}
export const host = environment("gateway", "local", "Gateway");
export const cloud = environment("worker-one", "worker", "Cloud worker", { desktop: true });
export const laptop = environment("node:laptop", "node", "Laptop");
export const offline = environment("node:offline", "node", "Offline laptop", {
  status: "unavailable",
});
export const setupHost: EnvironmentSummary = { ...host, desktopSetup: { state: "ready" } };

export const systemInfo: SystemInfoResult = {
  machineName: "Test Gateway",
  hostname: "gateway.test",
  platform: "linux",
  release: "test",
  arch: "x64",
  osLabel: "Linux",
  nodeVersion: "v26",
  pid: 1,
  uptimeMs: 1_000,
  cpuCount: 4,
  memoryTotalBytes: 8_192,
  memoryFreeBytes: 4_096,
  loadAverage: [0.5, 0.4, 0.3],
};

export type HostStats = NonNullable<NodeListNode["hostStats"]>;
export const nodeStats = (fields: Partial<HostStats> = {}): HostStats => ({
  cpuCount: 8,
  loadAverage: [2, 1, 1],
  memoryTotalBytes: 16 * GIB,
  memoryFreeBytes: 8 * GIB,
  diskTotalBytes: 1024 ** 4,
  diskAvailableBytes: 256 * GIB,
  updatedAtMs: Date.now(),
  ...fields,
});
export const node = (nodeId: string, hostStats?: HostStats): NodeListNode => ({
  nodeId,
  connected: hostStats !== undefined,
  paired: true,
  hostStats,
});
export const emptyHistory = (): SystemsHistoryResult => ({
  sampledAtMs: Date.now(),
  intervalMs: 60_000,
  gateway: [],
  nodes: [],
});

const cleanups: (() => void)[] = [];
/** Call it in `afterEach`. */
export function cleanupSystems(): void {
  cleanups.splice(0).forEach((cleanup) => cleanup());
  vi.useRealTimers();
  vi.restoreAllMocks();
}

export function systemsHarness(
  inventory: () => EnvironmentSummary[] | Promise<EnvironmentSummary[]> = () => [
    host,
    cloud,
    offline,
  ],
  nodes: () => NodeListNode[] = () => [node("offline")],
  overrides: Record<string, () => unknown> = {},
  providers: Provider[] = [],
) {
  const handlers: Record<string, () => unknown> = {
    "environments.list": async () => ({ environments: await inventory() }),
    "system.info": () => systemInfo,
    "node.list": () => ({ nodes: nodes() }),
    "systems.history": emptyHistory,
    ...overrides,
  };
  const request = vi.fn<RequestHandler>(async (method) => {
    const handler = handlers[method];
    if (!handler) {
      throw new Error(`Unexpected request: ${method}`);
    }
    return handler();
  });
  const source = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello(SYSTEMS_METHODS),
  });
  const events = new Set<GatewayEventListener>();
  Object.assign(source.gateway, {
    subscribeEvents: (listener: GatewayEventListener) => {
      events.add(listener);
      return () => events.delete(listener);
    },
  });
  const runtimeConfig = createRuntimeConfigCapability(source.gateway);
  const routeListeners = new Set<(state: { location: object }) => void>();
  let location = { pathname: "/systems", search: "", hash: "" };
  const router = {
    getState: () => ({ location }),
    subscribe: (listener: (state: { location: object }) => void) => {
      routeListeners.add(listener);
      return () => routeListeners.delete(listener);
    },
  };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useValue: { gateway: source.gateway, runtimeConfig, router, basePath: "" },
      },
      ...providers,
    ],
  });
  const store = TestBed.inject(SystemsStore);
  cleanups.push(() => {
    TestBed.resetTestingModule();
    runtimeConfig.dispose();
  });
  return {
    store,
    source,
    request,
    handlers,
    runtimeConfig,
    openRoute(pathname: string) {
      location = { pathname, search: "", hash: "" };
      routeListeners.forEach((listener) => listener({ location }));
    },
    events,
    calls: (method: string) => request.mock.calls.filter(([name]) => name === method),
    emit: (event: string, payload: unknown) => {
      for (const listener of [...events]) {
        listener({ type: "event", event, payload });
      }
    },
    replaceAccount() {
      Object.defineProperty(source.gateway, "connectionRevision", {
        value: source.gateway.connectionRevision + 1,
        configurable: true,
        writable: true,
      });
      source.publish({});
    },
  };
}

export function present(store: SystemsStore, presented = signal(true)) {
  const page = createPageInjector();
  store.bindPresentation(presented, { injector: page });
  TestBed.tick();
  return { presented, close: () => page.destroy() };
}

export async function open(test: ReturnType<typeof systemsHarness>) {
  const page = present(test.store);
  await vi.waitFor(() => {
    expect(test.store.inventory()?.gatewaySystemInfo).toBeTruthy();
    expect(test.store.inventoryPending()).toBe(false);
  });
  await settle();
  return page;
}

export async function settle() {
  for (let turn = 0; turn < 30; turn++) {
    await Promise.resolve();
  }
  TestBed.tick();
}
