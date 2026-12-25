import {
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
  type Type,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient, GatewayHelloOk } from "@ui/api/gateway.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { onTestFinished } from "vitest";
import { createGatewayFixture } from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY, type GatewayEvent } from "../../../../core/gateway/gateway.service";

/** Test support only. */
export function profileHello(
  scopes: readonly string[] = ["operator.write"],
  overrides: Partial<GatewayHelloOk> = {},
): GatewayHelloOk {
  return {
    type: "hello-ok",
    protocol: 4,
    auth: { role: "operator", scopes: [...scopes] },
    ...overrides,
  };
}

export function profileClient(
  request: (method: string, params?: unknown) => unknown,
  gatewayUrl = "ws://gateway.example.test/control",
): GatewayBrowserClient {
  const client = {
    gatewayUrl,
    request: async (method: string, params?: unknown) => request(method, params),
  };
  // SAFETY: the profile services only call request() and read gatewayUrl.
  return client as unknown as GatewayBrowserClient;
}

export function createProfileGateway(overrides: Partial<ApplicationGatewaySnapshot>) {
  const fixture = createGatewayFixture({
    hello: profileHello(),
    selfUser: { id: "profile-1", name: "Ada" },
    ...overrides,
  });
  const listeners = new Set<(event: GatewayEvent) => void>();
  const gateway: ApplicationGateway = Object.defineProperties(
    { ...fixture.gateway },
    {
      ...Object.getOwnPropertyDescriptors(fixture.gateway),
      connection: { value: { gatewayUrl: "ws://gateway.example.test", token: "", password: "" } },
      subscribeEvents: {
        value: (listener: (event: GatewayEvent) => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    },
  );
  return {
    ...fixture,
    gateway,
    emitEvent(event: string, payload: unknown = {}) {
      listeners.forEach((listener) => listener({ type: "event", event, payload }));
    },
  };
}

/** Creates the store in an injector of its own, as a component would. */
export function createStore<T>(
  store: Type<T>,
  gateway: ApplicationGateway,
  providers: Provider[] = [],
) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway }, ...providers],
  });
  const injector = createEnvironmentInjector([store], TestBed.inject(EnvironmentInjector));
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      injector.destroy();
    }
  };
  onTestFinished(destroy);
  return { store: injector.get(store), destroy };
}
