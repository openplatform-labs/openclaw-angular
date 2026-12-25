/// <reference lib="es2024.promise" />

import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { afterEach, expect, it, vi } from "vitest";
import {
  createGatewayResource,
  type GatewayReadContext,
  type GatewayResourceOptions,
} from "./gateway-resource";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  mockDocumentVisibility,
} from "./testing/gateway-fixture";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Data = readonly string[];
type Call<K, Q> = GatewayReadContext<Data, K, Q> & {
  resolve: (value: Data) => void;
  reject: (error: unknown) => void;
};

function mount<K = true, Q = undefined>(
  options: Omit<GatewayResourceOptions<Data, K, Q>, "read" | "injector" | "gateway"> = {},
  source = createGatewayFixture(),
) {
  const injector = createPageInjector();
  const calls: Call<K, Q>[] = [];
  const resource = createGatewayResource<Data, K, Q>({
    ...options,
    injector,
    gateway: () => source.gateway,
    read: (context) => {
      const { promise, resolve, reject } = Promise.withResolvers<Data>();
      calls.push({ ...context, resolve, reject });
      return promise;
    },
  });
  TestBed.tick();
  const settle = async () => {
    await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(resolve)));
    for (let turn = 0; turn < 10; turn++) {
      await Promise.resolve();
    }
    TestBed.tick();
  };
  return {
    source,
    injector,
    resource,
    calls,
    settle,
    async answer(index: number, value: Data) {
      calls[index]!.resolve(value);
      await settle();
    },
    async fail(index: number, error: unknown) {
      calls[index]!.reject(error);
      await settle();
    },
  };
}

it("loads once, then refreshes behind the content and keeps it when the refresh fails", async () => {
  const { resource, calls, answer, fail } = mount();
  expect(calls).toHaveLength(1);
  expect(resource.status()).toMatchObject({ phase: "loading", pending: true, refreshing: false });
  await answer(0, ["a"]);
  expect(resource.data()).toEqual(["a"]);
  expect(resource.status()).toMatchObject({ phase: "ready", pending: false, stale: false });

  const refreshed = resource.refresh();
  expect(resource.refresh()).toBe(refreshed);
  expect(calls).toHaveLength(2);
  expect(resource.status()).toMatchObject({ phase: "ready", refreshing: true });
  await fail(1, new Error("Disk is full"));
  expect(await refreshed).toBe(false);
  expect(resource.data()).toEqual(["a"]);
  expect(resource.status()).toMatchObject({
    phase: "ready",
    stale: true,
    canRetry: true,
    error: expect.stringContaining("Disk is full"),
  });

  void resource.refresh();
  expect(resource.status().error).toContain("Disk is full");
  const retried = resource.load();
  expect(resource.status().error).toBeNull();
  expect(calls[2]!.signal.aborted).toBe(true);
  await answer(3, ["b"]);
  expect(await retried).toBe(true);
  await answer(2, ["late"]);
  expect(resource.data()).toEqual(["b"]);
  expect(resource.status()).toMatchObject({ stale: false, failure: null });
});

it("offers a retry when the first load fails", async () => {
  const { resource, fail, answer } = mount();
  await fail(0, new Error("Nope"));
  expect(resource.status()).toMatchObject({ phase: "failed", canRetry: true });
  void resource.load();
  expect(resource.status()).toMatchObject({ phase: "loading", error: null });
  await answer(1, []);
  expect(resource.status().phase).toBe("ready");
  expect(resource.data()).toEqual([]);
});

it("drops an answer across a same-client reconnect, keeps the content and reads again", async () => {
  const { source, resource, calls, answer } = mount();
  await answer(0, ["a"]);
  void resource.refresh();
  source.publish({ phase: "reconnecting" });
  expect(calls[1]!.signal.aborted).toBe(true);
  await answer(1, ["old"]);
  expect(resource.data()).toEqual(["a"]);
  expect(resource.current()).toBe(false);
  expect(resource.status()).toMatchObject({ phase: "ready", stale: true, pending: false });
  expect(await resource.load()).toBe(false);

  source.publish({ phase: "connected" });
  TestBed.tick();
  expect(calls).toHaveLength(3);
  await answer(2, ["new"]);
  expect(resource.data()).toEqual(["new"]);
  expect(resource.current()).toBe(true);
  expect(resource.status().stale).toBe(false);
});

it("waits for a connection before the first read", async () => {
  const source = createGatewayFixture({ phase: "connecting" });
  const { resource, calls } = mount({}, source);
  expect(calls).toHaveLength(0);
  expect(resource.status().phase).toBe("disconnected");
  source.publish({ phase: "connected" });
  expect(calls).toHaveLength(1);
  expect(resource.status().phase).toBe("loading");
});

it("clears the data for another client and for another account", async () => {
  const source = createGatewayFixture({ selfUser: { id: "alice", name: "Alice" } });
  const { resource, calls, answer } = mount({}, source);
  await answer(0, ["alice"]);
  source.publish({ selfUser: { id: "bob", name: "Bob" } });
  expect(resource.data()).toBeUndefined();
  expect(resource.status().phase).toBe("loading");
  await answer(1, ["bob"]);
  source.publish({ client: gatewayClient() });
  expect(resource.data()).toBeUndefined();
  expect(calls).toHaveLength(3);
});

it("never shows one owner's data or answer as another's", async () => {
  const owner = signal<{ agent: string } | null>({ agent: "a" });
  const { resource, calls, answer } = mount({ owner });
  await answer(0, ["a"]);
  owner.set({ agent: "a" });
  TestBed.tick();
  expect(calls).toHaveLength(1);

  void resource.refresh();
  owner.set({ agent: "b" });
  // Before any effect has run.
  expect(resource.data()).toBeUndefined();
  await answer(1, ["late a"]);
  expect(resource.data()).toBeUndefined();
  expect(calls[2]!.owner).toEqual({ agent: "b" });
  await answer(2, ["b"]);
  expect(resource.data()).toEqual(["b"]);

  owner.set(null);
  TestBed.tick();
  expect(resource.data()).toBeUndefined();
  expect(resource.status().phase).toBe("idle");
  expect(resource.capture()).toBeNull();
  owner.set({ agent: "a" });
  TestBed.tick();
  expect(calls).toHaveLength(4);
});

it("keeps the content while a new query is read and drops the old query's answer", async () => {
  const query = signal("day");
  const { resource, calls, answer } = mount<true, string>({ query });
  await answer(0, ["day"]);
  query.set("week");
  TestBed.tick();
  expect(resource.data()).toEqual(["day"]);
  expect(resource.current()).toBe(false);
  expect(resource.status().refreshing).toBe(true);
  query.set("month");
  TestBed.tick();
  await answer(1, ["week"]);
  expect(resource.data()).toEqual(["day"]);
  expect(calls[2]!.query).toBe("month");
  await answer(2, ["month"]);
  expect(resource.data()).toEqual(["month"]);
  expect(resource.current()).toBe(true);
});

it("reads only with access, clears data when it is lost and reads when it returns", async () => {
  const canRead = gatewayHello([], ["operator.read"]);
  const cannot = gatewayHello([], []);
  const source = createGatewayFixture({ hello: cannot });
  const { resource, calls, answer } = mount(
    { access: ({ hello }) => hello?.auth.scopes?.includes("operator.read") === true },
    source,
  );
  expect(calls).toHaveLength(0);
  expect(resource.status().phase).toBe("denied");
  source.publish({ hello: canRead });
  TestBed.tick();
  await answer(0, ["secret"]);
  source.publish({ phase: "reconnecting", hello: null });
  TestBed.tick();
  expect(resource.data()).toEqual(["secret"]);
  source.publish({ phase: "connected", hello: cannot });
  expect(resource.data()).toBeUndefined();
  TestBed.tick();
  source.publish({ hello: canRead });
  TestBed.tick();
  expect(resource.data()).toBeUndefined();
  expect(calls).toHaveLength(2);
});

it("clears data when the gateway answers that the read scope is missing", async () => {
  const { resource, answer, fail } = mount({ describeError: () => "No permission" });
  await answer(0, ["a"]);
  void resource.refresh();
  await fail(
    1,
    new GatewayProtocolRequestError({
      code: "FORBIDDEN",
      message: "missing scope: operator.read",
      details: {
        code: "MISSING_SCOPE",
        missingScope: "operator.read",
        requiredScopes: ["operator.read"],
      },
    }),
  );
  expect(resource.data()).toBeUndefined();
  expect(resource.status()).toMatchObject({ phase: "failed", error: "No permission" });
});

it("repeats a read by itself while the gateway starts, without showing an error", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { resource, calls, fail, answer, injector } = mount();
  const starting = () =>
    new GatewayProtocolRequestError({
      code: "UNAVAILABLE",
      message: "starting",
      retryable: true,
      details: { code: "agent-database-inspection-pending" },
    });
  await fail(0, starting());
  expect(resource.status()).toMatchObject({
    phase: "loading",
    error: null,
    awaitingGateway: true,
  });
  vi.advanceTimersByTime(499);
  expect(calls).toHaveLength(1);
  vi.advanceTimersByTime(1);
  expect(calls).toHaveLength(2);
  await answer(1, ["a"]);
  expect(resource.status()).toMatchObject({ phase: "ready", awaitingGateway: false });
  void resource.refresh();
  await fail(2, starting());
  injector.destroy();
  vi.advanceTimersByTime(60_000);
  expect(calls).toHaveLength(3);
});

it("reads again when a draining gateway accepts work, without a reconnect", async () => {
  const { source, resource, calls, answer, fail } = mount();
  await answer(0, ["a"]);
  void resource.refresh();
  source.publish({ suspensionPhase: "draining" });
  await fail(1, new Error("closed"));
  expect(resource.status()).toMatchObject({ awaitingGateway: true, error: null, stale: true });
  expect(calls).toHaveLength(2);
  source.publish({ suspensionPhase: "accepting" });
  expect(calls).toHaveLength(3);
});

it("leaves the first read to the page when it is not automatic", async () => {
  const { source, resource, calls, answer } = mount({ automatic: false });
  expect(calls).toHaveLength(0);
  expect(resource.status().phase).toBe("idle");
  void resource.load();
  await answer(0, ["a"]);
  source.publish({ phase: "reconnecting" });
  source.publish({ phase: "connected" });
  expect(calls).toHaveLength(2);
});

it("polls only while connected and visible, joining a running read", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const visibility = mockDocumentVisibility();
  const { source, calls, answer } = mount({ pollMs: 1_000 });
  vi.advanceTimersByTime(3_000);
  expect(calls).toHaveLength(1);
  await answer(0, []);
  vi.advanceTimersByTime(1_000);
  expect(calls).toHaveLength(2);
  await answer(1, []);
  visibility("hidden");
  vi.advanceTimersByTime(5_000);
  expect(calls).toHaveLength(2);
  visibility("visible");
  expect(calls).toHaveLength(3);
  await answer(2, []);
  source.publish({ phase: "reconnecting" });
  TestBed.tick();
  vi.advanceTimersByTime(5_000);
  expect(calls).toHaveLength(3);
});

it("refreshes on activation when asked", async () => {
  mockDocumentVisibility();
  const { calls, answer } = mount({ refreshOnActivation: true });
  await answer(0, []);
  globalThis.dispatchEvent(new Event("focus"));
  document.dispatchEvent(new Event("visibilitychange"));
  expect(calls).toHaveLength(2);
});

it("applies events and guards the page's own requests", async () => {
  const query = signal("day");
  const { source, resource, calls, answer } = mount<true, string>({ query });
  expect(resource.update((rows) => [...rows, "x"])).toBe(false);
  await answer(0, ["a"]);
  expect(resource.update((rows) => [...rows, "b"])).toBe(true);
  expect(resource.data()).toEqual(["a", "b"]);
  const scope = resource.capture();
  expect(scope?.isCurrent()).toBe(true);
  query.set("week");
  expect(scope?.isCurrent()).toBe(false);
  TestBed.tick();
  expect(resource.set(["event"])).toBe(true);
  expect(calls[1]!.signal.aborted).toBe(true);
  await answer(1, ["late"]);
  expect(resource.data()).toEqual(["event"]);
  source.publish({ phase: "offline" });
  expect(resource.set(["offline"])).toBe(false);
});

const add = (item: string) => (rows: Data) => (rows.includes(item) ? rows : [...rows, item]);

it("shows an optimistic edit, keeps it over a refresh and rolls back only that edit", async () => {
  const { resource, answer, settle } = mount();
  await answer(0, ["a"]);
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const failing = resource.mutate({ apply: add("x"), run: () => first.promise });
  const passing = resource.mutate({ apply: add("y"), run: () => second.promise });
  expect(resource.data()).toEqual(["a", "x", "y"]);
  expect(resource.mutating()).toBe(2);
  void resource.refresh();
  await answer(1, ["a", "remote"]);
  expect(resource.data()).toEqual(["a", "remote", "x", "y"]);
  const error = new Error("rejected");
  first.reject(error);
  expect(await failing).toEqual({ status: "failed", error });
  expect(resource.data()).toEqual(["a", "remote", "y"]);
  second.resolve();
  expect(await passing).toEqual({ status: "done", result: undefined });
  await settle();
  expect(resource.data()).toEqual(["a", "remote", "y"]);
  expect(resource.mutating()).toBe(0);
});

it("merges the confirmed result and replaces a read that began before the write", async () => {
  const { resource, calls, answer, settle } = mount();
  await answer(0, ["a"]);
  void resource.refresh();
  const outcome = await resource.mutate({
    apply: add("draft"),
    run: async () => "saved",
    commit: (rows, saved) => [...rows, saved],
  });
  expect(outcome).toEqual({ status: "done", result: "saved" });
  expect(resource.data()).toEqual(["a", "saved"]);
  expect(calls).toHaveLength(3);
  await answer(1, ["a"]);
  expect(resource.data()).toEqual(["a", "saved"]);
  await answer(2, ["a", "saved", "z"]);
  await settle();
  expect(resource.data()).toEqual(["a", "saved", "z"]);
});

it.each(["reconnect", "owner", "destroy"] as const)(
  "retires a pending edit on %s",
  async (boundary) => {
    const owner = signal("a");
    const { source, resource, injector, answer } = mount({ owner });
    await answer(0, ["a"]);
    const write = Promise.withResolvers<void>();
    const pending = resource.mutate({ apply: add("x"), run: () => write.promise });
    if (boundary === "reconnect") {
      source.publish({ phase: "reconnecting" });
      source.publish({ phase: "connected" });
      expect(resource.data()).toEqual(["a"]);
    } else if (boundary === "owner") {
      owner.set("b");
      expect(resource.data()).toBeUndefined();
    } else {
      injector.destroy();
    }
    write.resolve();
    expect(await pending).toEqual({ status: "retired" });
    expect(resource.mutating()).toBe(0);
  },
);

it("does not send an edit without a connection", async () => {
  const { source, resource } = mount();
  source.publish({ phase: "offline" });
  const run = vi.fn(async () => undefined);
  expect(await resource.mutate({ run })).toEqual({ status: "unavailable" });
  expect(run).not.toHaveBeenCalled();
});

it("stops with its owner", async () => {
  const { source, injector, resource, calls, answer } = mount();
  injector.destroy();
  expect(calls[0]!.signal.aborted).toBe(true);
  await answer(0, ["late"]);
  expect(resource.data()).toBeUndefined();
  expect(source.listeners.size).toBe(0);
  expect(await resource.load()).toBe(false);
});

it("drives a component's template from its input through reconnect and destruction", async () => {
  const request = vi.fn(async (_method: string, params: unknown) => [JSON.stringify(params)]);
  const source = createGatewayFixture({ client: gatewayClient(request) });
  const agent = signal("a");
  @Component({ template: "{{ rows.status().phase }}:{{ rows.data() }}" })
  class Page {
    readonly rows = createGatewayResource<Data, string>({
      gateway: () => source.gateway,
      owner: agent,
      read: ({ client, owner }) => client.request<Data>("rows.list", { owner }),
    });
  }
  const view = TestBed.createComponent(Page);
  const text = () => (view.nativeElement as HTMLElement).textContent;
  await vi.waitFor(() => expect(text()).toBe('ready:{"owner":"a"}'));
  agent.set("b");
  TestBed.tick();
  expect(text()).toBe("loading:");
  await vi.waitFor(() => expect(text()).toBe('ready:{"owner":"b"}'));
  source.publish({ phase: "reconnecting" });
  await view.whenStable();
  expect(text()).toBe('ready:{"owner":"b"}');
  source.publish({ phase: "connected" });
  await view.whenStable();
  expect(request).toHaveBeenCalledTimes(3);
  view.destroy();
  expect(source.listeners.size).toBe(0);
});
