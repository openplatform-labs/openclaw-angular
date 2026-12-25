import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { createMcpAppApplication } from "./mcp-app-application";

/** Test support only: the application with a gateway that answers with `request`. */
export function createMcpAppContext(request: GatewayRequestHandler, scopes?: readonly string[]) {
  return createMcpAppApplication(createTestGatewayClient(request), scopes);
}
