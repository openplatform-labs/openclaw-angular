import { GatewayProtocolClient } from "@openclaw/gateway-client/protocol-client";
import { expectDefined } from "@openclaw/normalization-core";
import type {
  GatewayBrowserClient,
  GatewayBrowserClientOptions,
  GatewayEventFrame,
  GatewayHelloOk,
} from "@ui/api/gateway.ts";
import { createApplicationGateway } from "@ui/app/gateway-store.ts";
import { loadSettings } from "@ui/app/settings.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { onTestFinished, vi } from "vitest";

/**
 * Test support only: substitute for ui/src/app/gateway-store.test-support.ts, which replaces the
 * class of the client in its module. Bundled modules cannot be changed, so this one stops the real
 * client at its connection, and hands on what the gateway would answer there.
 */
type ClientEvents = Pick<GatewayBrowserClientOptions, "onHello" | "onClose">;
type Connection = {
  onHello(hello: GatewayHelloOk): void;
  onClose(
    context: { generation: number; code: number; reason: string; socketOpened: boolean },
    decision: { notify: boolean; retry: boolean },
  ): void;
};

export const GATEWAY_STORE_TEST_HELLO: GatewayHelloOk = {
  type: "hello-ok",
  protocol: 1,
  auth: { role: "operator", scopes: [] },
};

export function createGatewayEvent(
  event = "chat",
  payload: unknown = {},
  seq = 1,
): GatewayEventFrame {
  return { type: "event", event, payload, seq, stateVersion: { presence: seq, health: seq } };
}

function observeGatewayClient(client: GatewayBrowserClient) {
  Object.defineProperties(client, {
    recoveryScope: { configurable: true, writable: true, value: undefined },
    recoveryScopeReady: { configurable: true, writable: true, value: undefined },
    connectSent: { configurable: true, value: Promise.resolve(true) },
  });
  let connection: Connection | undefined;
  const testOptions: ClientEvents = {
    onHello: (hello) => expectDefined(connection, "started client").onHello(hello),
    onClose: ({ code, reason, willRetry }) =>
      expectDefined(connection, "started client").onClose(
        { generation: 1, code, reason, socketOpened: true },
        { notify: true, retry: willRetry },
      ),
  };
  const observed = Object.assign(client, {
    testOptions,
    started: 0,
    stopped: 0,
    request: vi.spyOn(client, "request").mockRejectedValue(new Error("unexpected gateway request")),
  });
  const start = observed.start.bind(observed);
  vi.spyOn(observed, "start").mockImplementation(() => {
    observed.started += 1;
    const connect = vi.spyOn(GatewayProtocolClient.prototype, "start").mockImplementation(function (
      this: GatewayProtocolClient<unknown>,
    ) {
      connection = this["opts"];
    });
    start();
    connect.mockRestore();
  });
  const stop = observed.stop.bind(observed);
  vi.spyOn(observed, "stop").mockImplementation(() => {
    observed.stopped += 1;
    stop();
  });
  return observed;
}

export function createGatewayStoreTestStore(
  params: NonNullable<Parameters<typeof createApplicationGateway>[3]> & {
    settings?: ReturnType<typeof loadSettings>;
    configureClient?: (client: ReturnType<typeof observeGatewayClient>) => void;
  } = {},
) {
  const clients: ReturnType<typeof observeGatewayClient>[] = [];
  const { settings = loadSettings(), configureClient, ...options } = params;
  const gateway = createApplicationGateway(settings, "", "", options);
  onTestFinished(
    gateway.subscribe(({ client }) => {
      if (client && !clients.some((observed) => observed === client)) {
        const observed = observeGatewayClient(client);
        clients.push(observed);
        configureClient?.(observed);
      }
    }),
  );
  return { gateway, clients, current: () => expectDefined(clients.at(-1), "gateway client") };
}

export function stubGatewayStoreTestGlobals() {
  vi.stubGlobal("localStorage", createStorageMock());
  vi.stubGlobal("sessionStorage", createStorageMock());
  vi.stubGlobal("navigator", { language: "en-US" } as Navigator);
  vi.stubGlobal("location", new URL("http://127.0.0.1:18789/"));
}
