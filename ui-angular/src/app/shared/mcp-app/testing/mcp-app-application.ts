import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/context-types.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";

/**
 * Test support only, also for the gallery, so without vitest: the members of the application that
 * the MCP apps read.
 */
export function createMcpAppApplication(
  client: GatewayBrowserClient,
  scopes: readonly string[] = ["operator.admin"],
) {
  const { gateway, publish, publishEvent } = createApplicationGateway();
  const hello = gatewayHelloForMethods(["mcp.app.discover"], scopes);
  const selected = { state: { selectedId: "main" }, listeners: new Set<() => void>() };
  // SAFETY: the MCP apps read no other member of these.
  const context = {
    basePath: "",
    gateway,
    agentSelection: {
      state: selected.state,
      subscribe: (listener: () => void) => {
        selected.listeners.add(listener);
        return () => void selected.listeners.delete(listener);
      },
    },
    agents: { state: { agentsList: null } },
    sessions: {
      state: { result: null, error: null },
      describe: async () => ({
        session: { key: "agent:main:one", kind: "direct", updatedAt: 1 },
      }),
      createResult: async () => ({ key: "agent:main:one" }),
    },
    navigate: () => undefined,
  } as unknown as ApplicationContext;
  const patch = (next: Partial<ApplicationGatewaySnapshot>) =>
    publish({ ...gateway.snapshot, ...next });
  patch({ client, phase: "connected", hello, sessionKey: "agent:main:one" });
  return {
    context,
    client,
    hello,
    patch,
    event: (event: string, payload: unknown = {}) =>
      publishEvent({ type: "event", event, payload }),
  };
}
