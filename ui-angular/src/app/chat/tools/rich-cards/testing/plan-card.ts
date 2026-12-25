import { createGatewayMetadataObserver } from "@ui/app/gateway-observers.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type {
  AutomationCreationCardPlan,
  AutomationCreationRow,
} from "@ui/lib/chat/automation-creation-card.ts";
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
import { ChatCreatedAutomations } from "../created-automations";
import { mountView } from "./mount-view";
import { withContext } from "./widget-cards";

/** Port of ui/src/pages/chat/components/chat-created-automations.test-support.tsx. */
export function mountPlan(
  rows: AutomationCreationRow[],
  handler: GatewayRequestHandler,
  scopes = ["operator.admin"],
  grouped = rows.length > 1,
) {
  const plan: AutomationCreationCardPlan = { grouped, rows };
  const request = vi.fn(handler);
  const source = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
      hello: gatewayHelloForMethods(["cron.get", "cron.update"], scopes),
    }),
  );
  const metadata = createGatewayMetadataObserver(
    (snapshot) => snapshot === source.gateway.snapshot,
  );
  let previous = source.gateway.snapshot;
  metadata.synchronize(previous, previous);
  source.gateway.subscribe((next) => {
    metadata.synchronize(previous, next);
    previous = next;
  });
  source.gateway.subscribeEvents((event) => metadata.receive(event, source.gateway.snapshot));
  const navigate = vi.fn<ApplicationContext["navigate"]>();
  const render = () => {
    const view = mountView(
      ChatCreatedAutomations,
      { plan },
      { providers: withContext({ basePath: "", gateway: source.gateway, navigate }) },
    );
    return {
      ...view,
      setPlan: (next: AutomationCreationCardPlan) => view.set({ plan: next }),
    };
  };
  const invalidate = () => source.publishEvent({ type: "event", event: "cron.inventory.changed" });
  return { ...render(), render, request, navigate, source, invalidate };
}
