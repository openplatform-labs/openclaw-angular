import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { readFullCronInventory } from "@ui/lib/cron/inventory-source.ts";
import { isGatewayAvailable } from "@ui/lib/gateway-availability.ts";
import type { CronContext } from "./cron-context";

/**
 * Starts the shared inventory read while the page chunk loads; the page then joins it. The
 * route loader of ui/src/pages/cron/route.tsx, for navigations without a query.
 */
export function prefetchCronInventory(
  context: Pick<CronContext, "gateway" | "agentSelection">,
  signal: AbortSignal,
): void {
  const { gateway, agentSelection } = context;
  const client = gateway.snapshot.client;
  const scopeId = agentSelection.state.scopeId;
  const canRead = () => {
    const { snapshot } = gateway;
    return (
      !signal.aborted &&
      snapshot.client === client &&
      isGatewayAvailable(snapshot) &&
      hasOperatorReadAccess(snapshot.hello?.auth ?? null) &&
      agentSelection.state.scopeId === scopeId &&
      document.visibilityState !== "hidden"
    );
  };
  if (client && canRead()) {
    // The page reads the same inventory and reports a failure.
    void readFullCronInventory(
      client,
      { agentId: scopeId || undefined, includeDeliveryPreviews: false },
      { signal, canRead },
    ).catch(() => {});
  }
}
