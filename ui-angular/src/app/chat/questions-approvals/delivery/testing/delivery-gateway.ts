import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import { vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";

/** A gateway that records its requests and sends events. */
export function createDeliveryGateway() {
  const request = vi.fn<RequestHandler>(async () => undefined);
  const fixture = createGatewayFixture({ client: gatewayClient(request) });
  const events = new Set<(event: GatewayEventFrame) => void>();
  Object.assign(fixture.gateway, {
    subscribeEvents(listener: (event: GatewayEventFrame) => void) {
      events.add(listener);
      return () => events.delete(listener);
    },
  });
  return {
    ...fixture,
    request,
    events,
    emit(event: string, payload: unknown = {}) {
      for (const listener of [...events]) {
        listener({ type: "event", event, payload });
      }
    },
  };
}
