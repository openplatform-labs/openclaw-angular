import { createServer, type IncomingMessage } from "node:http";
import { WebSocketServer } from "ws";
import { createMockGateway, host } from "./mock-gateway.ts";

function isLoopbackOrigin(origin: string | undefined): boolean {
  if (!origin) {
    return true;
  }
  const hostname = URL.parse(origin)?.hostname;
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

const mock = await createMockGateway(process.argv.slice(2));
const socketOrigin = mock.origin.replace("http:", "ws:");
const server = createServer((req, res) => {
  mock.handle(req, res);
});
const sockets = new WebSocketServer({
  server,
  verifyClient: ({ req }: { req: IncomingMessage }) => isLoopbackOrigin(req.headers.origin),
});
sockets.on("connection", (client, req) => {
  const gateway = mock.connect(new URL(req.url ?? "/", socketOrigin).href);
  gateway.onmessage = (event) => {
    client.send(event.data);
  };
  gateway.onclose = ({ code, reason }) => {
    if (code === 1000 || (code >= 3000 && code < 5000) || (code > 1006 && code < 1015)) {
      client.close(code, reason);
    } else {
      client.terminate();
    }
  };
  client.on("message", (data, isBinary) => {
    if (isBinary) {
      return;
    }
    try {
      gateway.send(data.toString());
    } catch (error) {
      console.error("[mock-gateway]", error);
      client.close(1011, "mock gateway failed");
    }
  });
  client.on("error", (error) => {
    console.error("[mock-gateway]", error.message);
  });
  client.on("close", () => {
    gateway.close();
  });
});

server.listen(mock.port, host, () => {
  console.log(`[mock-gateway] ${socketOrigin}`);
  console.log(`[mock-gateway] session: ${mock.sessionKey}`);
  // The in-page mock may throw in a timer. A browser would log that and go on.
  process.on("uncaughtException", (error) => {
    console.error("[mock-gateway]", error);
  });
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    process.exit(0);
  });
}
