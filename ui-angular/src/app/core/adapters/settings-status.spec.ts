import { TestBed } from "@angular/core/testing";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { expect, it, vi } from "vitest";
import { APPLICATION_RUNTIME } from "../runtime/application-runtime.token";
import { createSettingsStatus } from "./settings-status";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "./testing/gateway-fixture";

it("reads per connection and config revision and keeps the last status meanwhile", async () => {
  let answer = 0;
  const request = vi.fn<RequestHandler>(async () => ({ answer: ++answer }));
  const source = createGatewayFixture({ client: gatewayClient(request) });
  const listeners = new Set<() => void>();
  const runtimeConfig = {
    state: { configSnapshot: { hash: "one", appliedConfigHash: "one" } },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const publishConfig = (patch: Partial<typeof runtimeConfig.state.configSnapshot>) => {
    Object.assign(runtimeConfig.state.configSnapshot, patch);
    listeners.forEach((listener) => listener());
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_RUNTIME, useValue: { gateway: source.gateway, runtimeConfig } },
    ],
  });
  const injector = createPageInjector();
  const status = createSettingsStatus<{ answer: number }>({
    injector,
    method: "memory.status",
    access: hasOperatorReadAccess,
    configHash: "hash",
  });
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
  };
  await settle();
  expect(request).toHaveBeenCalledExactlyOnceWith("memory.status", {}, expect.anything());
  expect(status.data()).toEqual({ answer: 1 });

  publishConfig({ appliedConfigHash: "two" });
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  publishConfig({ hash: "two" });
  expect(status.current()).toBe(false);
  expect(status.data()).toEqual({ answer: 1 });
  await settle();
  expect(status.data()).toEqual({ answer: 2 });
  expect(status.current()).toBe(true);

  source.publish({ phase: "reconnecting" });
  await settle();
  expect(status.data()).toEqual({ answer: 2 });
  source.publish({ phase: "connected", hello: gatewayHello() });
  await settle();
  expect(request).toHaveBeenCalledTimes(3);

  source.publish({ hello: gatewayHello([], []) });
  await settle();
  expect(status.data()).toBeUndefined();
  expect(status.status().phase).toBe("denied");
  injector.destroy();
  expect([listeners.size, source.listeners.size]).toEqual([0, 0]);
});
