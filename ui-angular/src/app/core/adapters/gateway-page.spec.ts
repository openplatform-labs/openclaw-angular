import { effect, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, vi } from "vitest";
import { createGatewayPage, type GatewayPage, type GatewayPageOptions } from "./gateway-page";
import { createGatewayFixture, createPageInjector, gatewayHello } from "./testing/gateway-fixture";

function mount(gateway: GatewayPageOptions["gateway"], extra: GatewayPageOptions = {}) {
  const injector = createPageInjector();
  const callbacks = {
    onIdentityChange: vi.fn(),
    ensureInitialData: vi.fn(),
    invalidateRequests: vi.fn(),
    onPageActivation: vi.fn(),
    ...extra,
  };
  const page = createGatewayPage({ injector, gateway, ...callbacks });
  TestBed.tick();
  return { page, ...callbacks, injector };
}

it("retires requests synchronously on in-place reconnects and on destruction", () => {
  const source = createGatewayFixture();
  const abort = new AbortController();
  const invalidateRequests = vi.fn(() => abort.abort());
  const view = mount(() => source.gateway, { invalidateRequests });
  const { page } = view;
  const first = page.capture();
  expect(first).not.toBeNull();

  source.mutate({ phase: "reconnecting" });
  expect(abort.signal.aborted).toBe(true);
  expect(first && page.isCurrent(first)).toBe(false);
  expect(page.capture()).toBeNull();
  expect(page.snapshot()?.phase).toBe("reconnecting");

  source.mutate({ phase: "connected" });
  const reconnected = page.capture();
  expect(reconnected).not.toBeNull();
  expect(view.ensureInitialData).toHaveBeenCalledTimes(2);
  expect(view.onIdentityChange).not.toHaveBeenCalled();
  expect(invalidateRequests).toHaveBeenCalledTimes(2);

  view.injector.destroy();
  expect(source.listeners.size).toBe(0);
  expect(reconnected && page.isCurrent(reconnected)).toBe(false);
  expect([page.capture(), page.snapshot()]).toEqual([null, null]);
  expect(invalidateRequests).toHaveBeenLastCalledWith(
    expect.objectContaining({
      identityChanged: false,
      snapshot: expect.objectContaining({ phase: "stopped" }),
    }),
  );
});

it("rebinds a replacement gateway and ignores the retired one", () => {
  const first = createGatewayFixture();
  const second = createGatewayFixture(first.gateway.snapshot);
  const source = signal(first.gateway);
  const { page, onIdentityChange, invalidateRequests } = mount(source);
  const previous = page.capture();
  source.set(second.gateway);
  TestBed.tick();
  expect(previous && page.isCurrent(previous)).toBe(false);
  expect(
    page.isRouteDataCurrent({ gateway: first.gateway, gatewaySnapshot: first.gateway.snapshot }),
  ).toBe(false);
  expect([first.listeners.size, second.listeners.size]).toEqual([0, 1]);
  expect(onIdentityChange).toHaveBeenLastCalledWith(
    expect.objectContaining({ sourceChanged: true, identityChanged: true }),
  );
  const epoch = page.epoch();
  first.publish({ phase: "reconnecting" });
  expect([page.epoch(), page.connected()]).toEqual([epoch, true]);
  expect(invalidateRequests).toHaveBeenCalledOnce();
});

it("keeps identity through a reconnect but not through an account change", () => {
  const source = createGatewayFixture({ selfUser: { id: "alice", name: "Alice" } });
  const { page, onIdentityChange } = mount(() => source.gateway);
  source.publish({ phase: "reconnecting", hello: null, selfUser: undefined });
  source.publish({ phase: "connected", hello: gatewayHello() });
  source.publish({ selfUser: { id: "alice", name: "Alice" } });
  expect(onIdentityChange).not.toHaveBeenCalled();
  const stale = page.capture();
  source.publish({ selfUser: { id: "bob", name: "Bob" } });
  expect(stale && page.isCurrent(stale)).toBe(false);
  expect(onIdentityChange).toHaveBeenCalledOnce();
});

it("shows callbacks the new connection state, not the previous one", () => {
  const source = createGatewayFixture();
  const seen: unknown[] = [];
  let page: GatewayPage | undefined;
  const record = () => seen.push([page?.connected(), page?.client() !== null]);
  ({ page } = mount(() => source.gateway, { onSnapshot: record, invalidateRequests: record }));
  page.connected();
  seen.length = 0;
  source.publish({ phase: "offline", client: null });
  expect(seen).toEqual([
    [false, false],
    [false, false],
  ]);
});

it("updates readers and releases activation listeners with its owner", () => {
  const source = createGatewayFixture();
  const { page, injector, onPageActivation } = mount(() => source.gateway);
  const connected: boolean[] = [];
  effect(() => void connected.push(page.connected()), { injector });
  TestBed.tick();
  source.publish({ phase: "reconnecting" });
  TestBed.tick();
  expect(connected).toEqual([true, false]);

  document.dispatchEvent(new Event("visibilitychange"));
  globalThis.dispatchEvent(new Event("focus"));
  expect(onPageActivation).toHaveBeenCalledTimes(2);
  injector.destroy();
  document.dispatchEvent(new Event("visibilitychange"));
  globalThis.dispatchEvent(new Event("focus"));
  expect(onPageActivation).toHaveBeenCalledTimes(2);
});
