import { signal } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { GatewayProtocolClient } from "@openclaw/gateway-client/protocol-client";
import { expectDefined } from "@openclaw/normalization-core";
import type { RouteLocation } from "@openclaw/uirouter";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import {
  createGatewayEvent,
  createGatewayStoreTestStore,
} from "../../model-setup/testing/gateway-store";
import { ActivityPage } from "../activity.page";
import {
  activityHello,
  activityResponse,
  activitySettings,
  createActivityContext,
  render,
} from "./activity-fixtures";

export type TestActivityPage = ReturnType<typeof mountActivityPage>;

/** The page in its outlet, on a real gateway store. */
export function mountActivityPage(context: ApplicationContext, initial: RouteLocation) {
  const location = signal(initial);
  let source: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    deferBlockBehavior: DeferBlockBehavior.Playthrough,
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      {
        provide: ROUTE_PAGE,
        useValue: {
          routeId: signal("activity"),
          location,
          presented: signal(true),
          connect: (connected: RoutePageSource) => (source = connected),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ActivityPage);
  fixture.componentRef.setInput("routeId", "activity");
  fixture.autoDetectChanges();
  const container = fixture.nativeElement as HTMLElement;
  document.body.append(container);
  render();
  return {
    context,
    container,
    source: () => source,
    dispose: () => fixture.destroy(),
    setRouteLocation(next: RouteLocation) {
      location.set(next);
      render();
    },
  };
}

export const activityLocation = (search = "", pathname = "/activity"): RouteLocation => ({
  pathname,
  search,
  hash: "",
});

/** The client keeps its connection to itself, but asks it whether it is open. */
function connectionOf(client: GatewayBrowserClient) {
  let connection: GatewayProtocolClient<unknown> | undefined;
  const read = vi
    .spyOn(GatewayProtocolClient.prototype, "connected", "get")
    .mockImplementation(function (this: GatewayProtocolClient<unknown>) {
      connection = this;
      return false;
    });
  void client.connected;
  read.mockRestore();
  return expectDefined(connection, "connection of the client");
}

/** A connected gateway that answers like one with two running sessions. */
export function activityGateway() {
  const store = createGatewayStoreTestStore({ settings: activitySettings() });
  store.gateway.start();
  onTestFinished(() => {
    store.gateway.stop();
    localStorage.clear();
    sessionStorage.clear();
  });
  store
    .current()
    .request.mockImplementation(async (method, params) => activityResponse(method, params));
  store.current().testOptions.onHello?.(activityHello());
  return {
    ...store,
    context: createActivityContext(store.gateway),
    emitEvent: (event: string, payload: unknown) =>
      connectionOf(store.current())["opts"].onEvent?.(createGatewayEvent(event, payload)),
  };
}
