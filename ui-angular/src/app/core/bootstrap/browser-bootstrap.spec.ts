import { ConnectErrorDetailCodes } from "@openclaw/gateway-protocol/connect-error-details";
import { createStartupLifecycle } from "@ui/app/startup-lifecycle.ts";
import { createGatewayFixture } from "../adapters/testing/gateway-fixture";
import { recoverMissingCredentials } from "./browser-bootstrap";

const refused = {
  phase: "stopped",
  lastErrorCode: ConnectErrorDetailCodes.AUTH_TOKEN_MISSING,
} as const;

function start(attempted = false) {
  const { gateway, publish } = createGatewayFixture({ phase: "connecting", hello: null });
  const connect = vi.fn();
  Object.assign(gateway, {
    connection: { gatewayUrl: "wss://gateway.example/ui", token: "", password: "" },
    connect,
  });
  const answer = Promise.withResolvers<Response>();
  const fetched = vi.fn((_url: string, _init: RequestInit) => answer.promise);
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("location", new URL("https://gateway.example/ui/chat"));
  const lifecycle = createStartupLifecycle();
  const unsubscribe = recoverMissingCredentials({ gateway, basePath: "/ui", lifecycle, attempted });
  onTestFinished(() => {
    unsubscribe();
    lifecycle.stop();
    vi.unstubAllGlobals();
  });
  return { publish, lifecycle, fetched, answer, connect };
}

it("asks the page's server once when the first connection lacks a credential", async () => {
  const { publish, fetched, answer, connect } = start();
  publish(refused);
  publish(refused);
  await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
  expect(fetched.mock.lastCall?.[0]).toBe("/ui/.well-known/openclaw/browser-bootstrap");
  const credential = { bootstrapToken: "once", bootstrapProfile: "owner" };
  answer.resolve(Response.json(credential));
  await vi.waitFor(() => expect(connect).toHaveBeenCalledExactlyOnceWith(credential));
  publish(refused);
  expect(fetched).toHaveBeenCalledOnce();
});

it("abandons the question when the application ends", async () => {
  const { publish, lifecycle, fetched } = start();
  publish(refused);
  await vi.waitFor(() => expect(fetched).toHaveBeenCalled());
  lifecycle.stop();
  await vi.waitFor(() => expect(fetched.mock.lastCall?.[1].signal?.aborted).toBe(true));
});

type Publish = ReturnType<typeof start>["publish"];

it.each<[string, (publish: Publish) => void]>([
  [
    "after a connection",
    (publish) => {
      publish({ phase: "connected" });
      publish(refused);
    },
  ],
  [
    "for another refusal",
    (publish) =>
      publish({ phase: "stopped", lastErrorCode: ConnectErrorDetailCodes.PAIRING_REQUIRED }),
  ],
])("does not ask %s", async (_name, act) => {
  const { publish, fetched } = start();
  act(publish);
  await vi.dynamicImportSettled();
  expect(fetched).not.toHaveBeenCalled();
});

it("does not ask when a credential or gateway was given, or the application ended", async () => {
  const given = start(true);
  given.publish(refused);
  await vi.dynamicImportSettled();
  expect(given.fetched).not.toHaveBeenCalled();

  const ended = start();
  ended.publish(refused);
  ended.lifecycle.stop();
  await vi.dynamicImportSettled();
  expect(ended.fetched).not.toHaveBeenCalled();
});
