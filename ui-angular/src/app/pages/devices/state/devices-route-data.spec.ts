import { describe, expect, it } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { createProfileGateway } from "../../profile/state/testing/profile-fixture";
import { loadDevicesRouteData } from "./devices-route-data";
import { ALL_SCOPES, devicesHello, devicesRequest } from "./testing/devices-fixture";

function gatewayFor(request: ReturnType<typeof devicesRequest>, scopes: readonly string[]) {
  return createProfileGateway({
    client: gatewayClient((method, params) => request(method, params)),
    hello: devicesHello(scopes),
  });
}

describe("loadDevicesRouteData", () => {
  it("reads inventory and approvals from the current connection", async () => {
    const request = devicesRequest();
    const { gateway } = gatewayFor(request, ALL_SCOPES);
    const data = await loadDevicesRouteData(gateway);
    expect(data.gatewaySnapshot).toBe(gateway.snapshot);
    expect(data.devices.nodes).toHaveLength(1);
    expect(data.devices.devicesList?.paired).toHaveLength(1);
    expect(data.devices.execApprovalsSnapshot).toMatchObject({ hash: "initial" });
  });

  it("does not request nodes without operator.read", async () => {
    const request = devicesRequest();
    const { gateway } = gatewayFor(request, ["operator.sessions.read", "operator.pairing"]);
    const data = await loadDevicesRouteData(gateway);
    expect(request.mock.calls.map(([method]) => method)).toEqual(["device.pair.list"]);
    expect(data.devices.nodes).toEqual([]);
  });

  it("requests nothing while disconnected", async () => {
    const request = devicesRequest();
    const { gateway, publish } = gatewayFor(request, ALL_SCOPES);
    publish({ phase: "reconnecting" });
    await loadDevicesRouteData(gateway);
    expect(request).not.toHaveBeenCalled();
  });
});
