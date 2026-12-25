import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  hasOperatorAdminAccess,
  hasOperatorPairingAccess,
  hasOperatorReadAccess,
} from "@ui/app/operator-access.ts";
import {
  createInitialDevicesState,
  loadDevices,
  loadExecApprovals,
  loadNodes,
  type DevicesPageDataState,
} from "@ui/lib/nodes/page-operations.ts";

export type DevicesRouteData = {
  gateway: ApplicationGateway;
  gatewaySnapshot: ApplicationGatewaySnapshot;
  devices: DevicesPageDataState;
};

/** First read of the page, from the connection that is current when it is called. */
export async function loadDevicesRouteData(gateway: ApplicationGateway): Promise<DevicesRouteData> {
  const gatewaySnapshot = gateway.snapshot;
  const { client, phase, hello } = gatewaySnapshot;
  const devices = createInitialDevicesState({ client, connected: phase === "connected" });
  if (phase === "connected" && client) {
    const auth = hello?.auth ?? null;
    await Promise.all([
      hasOperatorReadAccess(auth) && loadNodes(devices),
      Promise.allSettled([
        (!auth || hasOperatorPairingAccess(auth)) && loadDevices(devices),
        hasOperatorAdminAccess(auth) && loadExecApprovals(devices),
      ]),
    ]);
  }
  return { gateway, gatewaySnapshot, devices };
}
