import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { RuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import { createInitialConfigState } from "@ui/lib/config/config-state-model.ts";
import { onTestFinished, vi } from "vitest";
import { gatewayClient } from "../../../../core/adapters/testing/gateway-fixture";
import { NavigationService } from "../../../../core/routing/navigation.service";
import type { ApplicationRuntime } from "../../../../core/runtime/application-runtime";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../../core/runtime/application-runtime.token";
import {
  createProfileGateway,
  createStore,
  profileHello,
} from "../../../profile/state/testing/profile-fixture";
import { DevicesPageStore } from "../devices-page.store";
import { loadDevicesRouteData } from "../devices-route-data";

/** Test support only. */
export type DevicesRequest = (method: string, params?: unknown) => Promise<unknown>;

export const PAIRED = {
  deviceId: "device-1",
  displayName: "MacBook Pro",
  tokens: [{ role: "operator", scopes: [] }],
};
export const DEVICE = { id: "device-1", name: "MacBook Pro" };
export const GATEWAY_PRESENCE = { mode: "gateway", host: "Gateway host", ts: 1_000 };
export const ALL_SCOPES = ["operator.read", "operator.pairing", "operator.admin"];

export function responseFor(method: string): unknown {
  switch (method) {
    case "system-presence":
      return [GATEWAY_PRESENCE];
    case "node.list":
      return { nodes: [{ nodeId: "node-1", displayName: "Office Mac" }] };
    case "device.pair.list":
      return { paired: [PAIRED], pending: [] };
    case "exec.approvals.get":
    case "exec.approvals.node.get":
      return { path: "/x.json", exists: true, hash: "initial", file: { version: 1 } };
    case "environments.list":
      return { environments: [] };
    case "system.info":
      return { hostname: "host" };
    default:
      return {};
  }
}

export function devicesHello(
  scopes: readonly string[] = ["operator.read", "operator.pairing"],
  methods: readonly string[] = [],
  roleAllowsAdmin?: boolean,
): GatewayHelloOk {
  return profileHello(scopes, {
    auth: { role: "operator", scopes: [...scopes], roleAllowsAdmin },
    features: { methods: [...methods] },
    snapshot: { presence: [GATEWAY_PRESENCE] },
  });
}

export function devicesRequest(overrides: Record<string, (params: unknown) => unknown> = {}) {
  return vi.fn<DevicesRequest>(async (method, params) =>
    method in overrides ? overrides[method]?.(params) : responseFor(method),
  );
}

export function callCount(request: ReturnType<typeof devicesRequest>, method: string): number {
  return request.mock.calls.filter(([called]) => called === method).length;
}

export function createConfigFixture() {
  const listeners = new Set<() => void>();
  const state = createInitialConfigState();
  const capability = {
    state,
    canPatch: true,
    ensureLoaded: vi.fn(async () => undefined),
    refresh: vi.fn(async () => undefined),
    discardDraft: vi.fn(async () => undefined),
    agentEntry: vi.fn((agentId: string) => ({ path: ["agents", "entries", agentId] })),
    patchForm: vi.fn(),
    removeFormValue: vi.fn(),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { ...capability, listeners, publish: () => listeners.forEach((listener) => listener()) };
}

type MountOptions = {
  request?: ReturnType<typeof devicesRequest>;
  scopes?: readonly string[];
  methods?: readonly string[];
  snapshot?: Partial<ApplicationGatewaySnapshot>;
  runtimeConfig?: (
    gateway: ReturnType<typeof createProfileGateway>["gateway"],
  ) => RuntimeConfigCapability;
};

export function mountDevices(options: MountOptions = {}) {
  const request = options.request ?? devicesRequest();
  const client = gatewayClient((method, params) => request(method, params));
  const gateway = createProfileGateway({
    client,
    hello: devicesHello(options.scopes, options.methods),
    ...options.snapshot,
  });
  const config = createConfigFixture();
  const runtimeConfig = options.runtimeConfig?.(gateway.gateway) ?? config;
  const location = signal({ pathname: "/settings/devices", search: "", hash: "" });
  const routeId = signal("devices");
  const openDevicePairSetup = vi.fn(async () => undefined);
  const { store, destroy } = createStore(DevicesPageStore, gateway.gateway, [
    // SAFETY: the store only reads runtimeConfig from the runtime.
    {
      provide: APPLICATION_RUNTIME,
      useValue: { runtimeConfig } as unknown as ApplicationRuntime,
    },
    { provide: NavigationService, useValue: { location, routeId } },
    { provide: APPLICATION_CONTEXT, useValue: { overlays: { openDevicePairSetup } } },
  ]);
  TestBed.tick();
  return {
    ...gateway,
    client,
    request,
    config,
    openDevicePairSetup,
    store,
    destroy,
    /** Loads route data and waits until the inventory settled. */
    async load() {
      store.setRouteData(await loadDevicesRouteData(gateway.gateway));
      await vi.waitFor(() => {
        if (!store.inventoryReady() || store.inventoryPending()) {
          throw new Error("inventory pending");
        }
      });
    },
    navigate(id: string) {
      routeId.set(id);
      location.set({ pathname: `/${id}`, search: "", hash: "" });
      TestBed.tick();
    },
  };
}

/** Under test the UI only accepts a localStorage that is a plain value. */
export function stubLocalDeviceIdentity(): void {
  const items = new Map([
    [
      "openclaw-device-identity-v1",
      JSON.stringify({ version: 1, deviceId: "00", publicKey: "AA", privateKey: "AA" }),
    ],
  ]);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  });
  vi.stubGlobal("crypto", { subtle: { digest: async () => new Uint8Array([0]).buffer } });
  onTestFinished(() => void vi.unstubAllGlobals());
}
