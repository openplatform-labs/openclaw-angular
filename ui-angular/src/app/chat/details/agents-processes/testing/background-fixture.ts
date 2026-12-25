import type { EnvironmentProviders, Provider } from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createTestSessionCapability } from "@ui/lib/sessions/session-capability.test-support.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { vi } from "vitest";
import { flush } from "../../../tools/cards/testing/settle";
import { provideDetailsContext } from "../../shell/testing/details-fixture";

/** Test support only: the real session store on a scripted gateway. */
export function connectBackground(
  request: GatewayRequestHandler,
  methods: readonly string[],
  providers: (Provider | EnvironmentProviders)[] = [],
) {
  const fixture = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
      hello: gatewayHelloForMethods(methods),
      assistantAgentId: "main",
      sessionKey: "agent:main:main",
    }),
  );
  const sessions = createTestSessionCapability(fixture.gateway);
  const agents = { state: { agentsList: null }, subscribe: () => () => undefined };
  provideDetailsContext(fixture, { agents, sessions }, providers);
  return {
    sessions,
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      fixture.publish({ ...fixture.gateway.snapshot, ...patch });
      flush();
    },
    publishEvent(event: string, payload: unknown) {
      fixture.publishEvent({ type: "event", event, payload });
      flush();
    },
  };
}

/** Draws, and lets the scripted time pass. */
export async function advance(milliseconds = 0): Promise<void> {
  flush();
  await vi.advanceTimersByTimeAsync(milliseconds);
  flush();
  await vi.advanceTimersByTimeAsync(0);
  flush();
}

export const recordOf = (value: unknown): Readonly<Record<string, unknown>> =>
  value !== null && typeof value === "object" ? { ...value } : {};
