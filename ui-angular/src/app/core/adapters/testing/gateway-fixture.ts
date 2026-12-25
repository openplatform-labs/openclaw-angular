import {
  createEnvironmentInjector,
  EnvironmentInjector,
  type EnvironmentProviders,
  type Provider,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient, GatewayHelloOk } from "@ui/api/gateway.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { onTestFinished, vi } from "vitest";

/** Test support only. Gateway stand-in with controllable snapshots and requests. */
export function gatewayHello(
  methods: readonly string[] = [],
  scopes: readonly string[] = ["operator.admin"],
): GatewayHelloOk {
  return {
    type: "hello-ok",
    protocol: 4,
    features: { methods: [...methods] },
    auth: { role: "operator", scopes: [...scopes] },
  };
}

export type RequestHandler = (
  method: string,
  params: unknown,
  options?: { signal?: AbortSignal },
) => Promise<unknown>;

export function gatewayClient(request: RequestHandler = async () => undefined) {
  // SAFETY: the adapters only call request() and read optional recovery fields.
  return { request } as unknown as GatewayBrowserClient;
}

export function createGatewayFixture(overrides: Partial<ApplicationGatewaySnapshot> = {}) {
  let snapshot: ApplicationGatewaySnapshot = {
    client: gatewayClient(),
    phase: "connected",
    offlineStable: false,
    hello: gatewayHello(),
    canvasPluginSurfaceUrl: null,
    assistantAgentId: null,
    sessionKey: "",
    lastError: null,
    lastErrorCode: null,
    ...overrides,
  };
  const listeners = new Set<(value: ApplicationGatewaySnapshot) => void>();
  const store = {
    connectionRevision: 0,
    get snapshot() {
      return snapshot;
    },
    subscribe(listener: (value: ApplicationGatewaySnapshot) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    // SAFETY: the adapters only read the snapshot and revision and subscribe.
    gateway: store as unknown as ApplicationGateway,
    listeners,
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      snapshot = { ...snapshot, ...patch };
      for (const listener of [...listeners]) {
        listener(snapshot);
      }
    },
    /** Publishes the same object again, as a store that mutates in place does. */
    mutate(patch: Partial<ApplicationGatewaySnapshot>) {
      Object.assign(snapshot, patch);
      for (const listener of [...listeners]) {
        listener(snapshot);
      }
    },
  };
}

/**
 * An injector standing in for a page, destroyed separately from the test bed. One that is still
 * alive when the test ends is destroyed then: spec files share a document, so its listeners would
 * run in later files.
 */
export function createPageInjector(
  providers: (Provider | EnvironmentProviders)[] = [],
): EnvironmentInjector {
  const injector = createEnvironmentInjector(providers, TestBed.inject(EnvironmentInjector));
  onTestFinished(() => {
    if (!injector.destroyed) {
      injector.destroy();
    }
  });
  return injector;
}

export function mockDocumentVisibility(initial: DocumentVisibilityState = "visible") {
  let visibility = initial;
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  return (next: DocumentVisibilityState) => {
    visibility = next;
    document.dispatchEvent(new Event("visibilitychange"));
  };
}
