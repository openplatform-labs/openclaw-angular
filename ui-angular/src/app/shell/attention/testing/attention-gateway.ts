import {
  client,
  createGatewayHarness,
  type RequestFn,
} from "@ui/app/overlays-access.test-support.ts";

/** Test support only: a gateway whose hello offers these methods. */
export function createAttentionGateway(
  request: RequestFn = async () => ({}),
  { scopes = ["operator.read"], methods = ["mentions.dismiss"] } = {},
) {
  const harness = createGatewayHarness(client(request));
  const { hello } = harness.gateway.snapshot;
  if (!hello) {
    throw new Error("The gateway of the test has no hello.");
  }
  harness.update({
    hello: { ...hello, auth: { role: "operator", scopes }, features: { methods } },
  });
  return harness;
}
