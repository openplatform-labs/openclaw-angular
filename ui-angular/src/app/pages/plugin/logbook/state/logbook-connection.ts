import type { GatewayBrowserClient } from "@ui/api/gateway.ts";

/** What the Logbook needs of the page around it. A new connection mounts a new Logbook. */
export abstract class LogbookConnection {
  /** Null while the gateway is not connected. */
  abstract readonly client: GatewayBrowserClient | null;
  /** Resolves when the reader leaves this address or the connection ends. */
  abstract retired(): Promise<void>;
}
