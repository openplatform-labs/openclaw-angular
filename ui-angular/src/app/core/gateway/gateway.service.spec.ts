import { ApplicationRef, Component, DestroyRef, effect, inject } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayBrowserClient, type GatewayHelloOk } from "@ui/api/gateway.ts";
import { createApplicationGateway } from "@ui/app/gateway-store.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { APPLICATION_GATEWAY, GatewayService, type GatewayEvent } from "./gateway.service";

const hello: GatewayHelloOk = {
  type: "hello-ok",
  protocol: 4,
  features: { methods: ["sessions.list"] },
  auth: { role: "operator", scopes: ["operator.read"] },
};

function setup() {
  const base = createApplicationGateway(loadSettings());
  let snapshot = base.snapshot;
  const listeners = new Set<(snapshot: ApplicationGatewaySnapshot) => void>();
  const events = new Set<(event: GatewayEvent) => void>();
  const client = new GatewayBrowserClient({ url: "ws://test.invalid" });
  const request = vi.fn(async (): Promise<unknown> => ({ sessions: [] }));
  Object.defineProperty(client, "request", { value: request });
  const store: ApplicationGateway = {
    ...base,
    get snapshot() {
      return snapshot;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    subscribeEvents: (listener) => {
      events.add(listener);
      return () => events.delete(listener);
    },
  };
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: store }],
  });
  return {
    client,
    events,
    listeners,
    request,
    service: TestBed.inject(GatewayService),
    emit: (event: string) =>
      events.forEach((listener) => listener({ type: "event", event, payload: null })),
    publish: (patch: Partial<ApplicationGatewaySnapshot>) => {
      snapshot = { ...snapshot, ...patch };
      listeners.forEach((listener) => listener(snapshot));
    },
  };
}

describe("GatewayService", () => {
  it("mirrors the store in signals", () => {
    const { service, publish } = setup();
    const phases: string[] = [];
    TestBed.runInInjectionContext(() => effect(() => phases.push(service.phase())));
    TestBed.tick();
    expect(service.connected()).toBe(false);
    expect(service.isMethodAdvertised("sessions.list")).toBeNull();

    publish({ phase: "connected", hello });
    TestBed.tick();

    expect(phases.at(-1)).toBe("connected");
    expect(service.hello()).toBe(hello);
    expect(service.isMethodAdvertised("sessions.list")).toBe(true);
    expect(service.isMethodAdvertised("cron.list")).toBe(false);

    publish({ phase: "reconnecting", lastError: "unauthorized", lastErrorCode: "AUTH" });
    expect(service.connected()).toBe(false);
    expect(service.lastError()).toBe("unauthorized");
    expect(service.lastErrorCode()).toBe("AUTH");
  });

  it("forwards requests only while connected", async () => {
    const { client, publish, request, service } = setup();
    await expect(service.request("sessions.list")).rejects.toThrow("sessions.list");
    expect(request).not.toHaveBeenCalled();

    publish({ phase: "connected", hello, client });
    await expect(service.request("sessions.list", { limit: 1 })).resolves.toEqual({ sessions: [] });
    expect(request).toHaveBeenCalledWith("sessions.list", { limit: 1 }, undefined);

    request.mockRejectedValueOnce(new Error("denied"));
    await expect(service.request("sessions.list")).rejects.toThrow("denied");
  });

  it("filters events and stops with the component that subscribed", () => {
    const { emit, events, service } = setup();
    const received: string[] = [];

    @Component({ template: "" })
    class Subscriber {
      constructor() {
        inject(GatewayService).onEvent("cron", ({ event }) => received.push(event));
      }
    }
    const fixture = TestBed.createComponent(Subscriber);
    const stopAll = service.onEvent("*", ({ event }) => received.push(`all:${event}`));

    emit("cron");
    emit("presence");
    expect(received).toEqual(["cron", "all:cron", "all:presence"]);

    fixture.destroy();
    expect(events.size).toBe(1);
    stopAll();
    expect(events.size).toBe(0);
  });

  it("releases an explicit DestroyRef when stopped early", () => {
    const { events, service } = setup();
    const destroyRef = TestBed.inject(ApplicationRef).injector.get(DestroyRef);
    service.onEvent("cron", () => {}, { destroyRef })();
    expect(events.size).toBe(0);
  });

  it("unsubscribes from the store when the application is destroyed", () => {
    const { listeners } = setup();
    expect(listeners.size).toBe(1);
    TestBed.resetTestingModule();
    expect(listeners.size).toBe(0);
  });
});
