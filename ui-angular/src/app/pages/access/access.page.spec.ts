import { Component, inject, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { AccessHost } from "@ui/pages/access/access-host.ts";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import { describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { createRolesContext } from "../roles/testing/roles-context";
import { ACCESS_HOST } from "./access-host.token";
import { AccessPage } from "./access.page";
import { People } from "./people/people";

@Component({ selector: "app-access-people", template: "" })
class PeopleStub {
  readonly params = input<AccessParams>({});
  readonly host: AccessHost = inject(ACCESS_HOST);
}

function open(enabled: boolean, search = "") {
  const listeners = new Set<() => void>();
  const refreshed = Promise.withResolvers<void>();
  const config = {
    current: { openclawIdEnabled: enabled },
    refresh: vi.fn((_options: { ifNeeded: boolean; signal: AbortSignal }) => refreshed.promise),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const context = Object.assign(createRolesContext().context, { config }) as ApplicationContext;
  const location = signal({ pathname: "/access", search, hash: "" });
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: { location, connect: (source: RoutePageSource) => (route = source) },
      },
    ],
  });
  TestBed.overrideComponent(AccessPage, {
    remove: { imports: [People] },
    add: { imports: [PeopleStub] },
  });
  const fixture = TestBed.createComponent(AccessPage);
  fixture.componentRef.setInput("routeId", "access");
  const people = (): PeopleStub =>
    fixture.debugElement.children[0]!.componentInstance as PeopleStub;
  return {
    config,
    fixture,
    location,
    people,
    refreshed,
    reload: () => route?.reload?.(),
    status: () => route?.status(),
    enable: (value: boolean) => {
      config.current = { openclawIdEnabled: value };
      listeners.forEach((listener) => listener());
    },
  };
}

describe("AccessPage", () => {
  it("is there only with OpenClaw ID, also when that changes later", async () => {
    const page = open(true);
    await page.fixture.whenStable();
    expect(page.status()).toEqual({ kind: "pending" });
    expect(page.config.refresh.mock.calls[0]![0].ifNeeded).toBe(true);
    page.refreshed.resolve();
    await page.fixture.whenStable();
    await vi.waitFor(() => expect(page.status()).toEqual({ kind: "ready" }));
    page.enable(false);
    expect(page.status()).toEqual({ kind: "not-found" });
    page.enable(true);
    expect(page.status()).toEqual({ kind: "ready" });
  });

  it("reports a failed read of the config and reads it again", async () => {
    const page = open(true);
    const error = new Error("offline");
    page.refreshed.reject(error);
    await vi.waitFor(() => expect(page.status()).toEqual({ kind: "error", error }));
    page.config.refresh.mockResolvedValue(undefined);
    await page.reload();
    expect(page.status()).toEqual({ kind: "ready" });
  });

  it("hands on the link and follows the next one", async () => {
    const page = open(true, "?member=acct-a&device=iroh%3Aa&other=1");
    await page.fixture.whenStable();
    expect(page.people().params()).toEqual({ member: "acct-a", device: "iroh:a" });
    page.location.set({ pathname: "/access", search: "?request=node%3A1", hash: "" });
    await page.fixture.whenStable();
    expect(page.people().params()).toEqual({ request: "node:1" });
  });

  it("ends every request when it is left", async () => {
    const page = open(true);
    await page.fixture.whenStable();
    const { host } = page.people();
    expect(host.signal.aborted).toBe(false);
    page.fixture.destroy();
    expect(host.signal.aborted).toBe(true);
    expect(page.config.refresh.mock.calls[0]![0].signal.aborted).toBe(true);
  });
});
