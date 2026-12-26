import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
} from "../adapters/testing/gateway-fixture";
import { createRuntimeConfig } from "./runtime-config";

it("reads the configuration that a page asked for just before the connection", async () => {
  const request = vi.fn(async () => ({
    path: "openclaw.json",
    valid: true,
    config: {},
    hash: "1",
  }));
  const { gateway, publish } = createGatewayFixture({
    phase: "connecting",
    client: gatewayClient(request),
    hello: gatewayHello(["config.get"]),
  });
  // With a configuration for the start, the store reads nothing by itself on a connection.
  const store = createRuntimeConfig(gateway, { current: () => ({}), subscribe: () => () => {} });
  void store.ensureLoaded();
  publish({ phase: "connected" });
  await vi.waitFor(() => expect(store.state.configSnapshot?.hash).toBe("1"));
  expect(request).toHaveBeenCalledOnce();

  publish({ phase: "reconnecting" });
  store.dispose();
  void store.ensureLoaded();
  publish({ phase: "connected" });
  expect(request).toHaveBeenCalledOnce();
});
