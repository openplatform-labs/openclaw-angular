import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { onTestFinished, vi } from "vitest";
import { gatewayHello } from "../../adapters/testing/gateway-fixture";

type RequestFrame = { id: string; method: string; params: unknown };
export type SocketHandlers = Record<string, (params: unknown) => unknown>;

/**
 * Test support only. Replaces WebSocket with a scripted gateway, so that the real client and stores
 * run. A method without a handler is not advertised and fails.
 */
export function installGatewaySocket(
  handlers: SocketHandlers = {},
  auth: GatewayHelloOk["auth"] = { role: "operator", scopes: ["operator.admin"] },
  snapshot?: GatewayHelloOk["snapshot"],
) {
  const sockets: ScriptedSocket[] = [];
  const requests: { url: string; method: string; params: unknown }[] = [];
  const hello: GatewayHelloOk = {
    ...gatewayHello(Object.keys(handlers)),
    auth,
    ...(snapshot ? { snapshot } : {}),
  };

  class ScriptedSocket extends EventTarget {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readyState = ScriptedSocket.CONNECTING;

    constructor(readonly url: string) {
      super();
      sockets.push(this);
      queueMicrotask(() => {
        this.readyState = ScriptedSocket.OPEN;
        this.dispatchEvent(new Event("open"));
        this.emit("connect.challenge", { nonce: "nonce", ts: Date.now() });
      });
    }

    send(data: string): void {
      // SAFETY: the gateway client only sends request frames.
      const { id, method, params } = JSON.parse(data) as RequestFrame;
      requests.push({ url: this.url, method, params });
      void Promise.resolve()
        .then(() => {
          if (method === "connect") {
            return hello;
          }
          const handler = handlers[method];
          if (!handler) {
            throw new Error(`Unexpected request: ${method}`);
          }
          return handler(params);
        })
        .then(
          (payload) => this.receive({ type: "res", id, ok: true, payload }),
          (error: unknown) =>
            this.receive({
              type: "res",
              id,
              ok: false,
              error: { code: "INVALID_REQUEST", message: String(error) },
            }),
        );
    }

    close(code = 1000, reason = ""): void {
      if (this.readyState !== ScriptedSocket.CLOSED) {
        this.readyState = ScriptedSocket.CLOSED;
        this.dispatchEvent(new CloseEvent("close", { code, reason }));
      }
    }

    emit(event: string, payload: unknown): void {
      this.receive({ type: "event", event, payload });
    }

    private receive(frame: unknown): void {
      if (this.readyState === ScriptedSocket.OPEN) {
        this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(frame) }));
      }
    }
  }

  vi.stubGlobal("WebSocket", ScriptedSocket);
  vi.stubGlobal("matchMedia", (media: string) =>
    Object.assign(new EventTarget(), { media, matches: false }),
  );
  // ui/src ignores the storage of jsdom under Vitest.
  vi.stubGlobal("localStorage", createStorageMock());
  vi.stubGlobal("sessionStorage", createStorageMock());
  vi.stubGlobal("fetch", async () =>
    Response.json({ basePath: "", pluginAssetsRequireAuth: false }),
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return {
    sockets,
    requests,
    calls: (method: string) => requests.filter((request) => request.method === method),
    current: () => {
      const socket = sockets.at(-1);
      if (!socket) {
        throw new Error("The client has not opened a socket.");
      }
      return socket;
    },
  };
}
