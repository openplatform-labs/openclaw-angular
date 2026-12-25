/**
 * MCP apps: views that a plugin or an MCP server draws in a sandboxed frame.
 *
 * To show an app that the gateway has started, as a board or a tool result does:
 *
 *     <app-lazy-mcp-app-view [view]="{ sessionKey, viewId, title, surface: 'board' }">
 *       what is shown while the code loads
 *     </app-lazy-mcp-app-view>
 *
 * When such a view leaves, its app may save its state first: change the view through
 * `createMcpAppRetirement`, or call `teardown()` on the element.
 *
 * MCP_APP_VIEW is the same view as a LazyComponent, for a part that draws those itself.
 *
 * What runs an app is the original owner of ui/src with @modelcontextprotocol/ext-apps and
 * @modelcontextprotocol/client. It is a chunk of its own: never import McpAppView directly.
 */

export { LazyMcpAppView } from "./view/lazy-mcp-app-view";
export { MCP_APP_VIEW, type LazyMcpAppViewSource } from "./view/mcp-app-view.token";
export { createMcpAppRetirement, type McpAppRetirementContent } from "./view/mcp-app-retirement";
export type { McpAppViewElement, McpAppViewProps } from "./view/view-element";

export { McpAppCatalog, type McpAppCatalogSurface } from "./catalog/mcp-app-catalog";
export {
  createMcpAppCatalog,
  type McpAppCatalogOptions,
  type McpAppCatalogSnapshot,
  type McpAppCatalogStore,
} from "./catalog/create-mcp-app-catalog";
export { McpAppDiscoveryStatus } from "./catalog/mcp-app-discovery-status";
export { McpAppIcon } from "./catalog/mcp-app-icon";

export { McpAppContextStrip } from "./context/mcp-app-context-strip";

export { mcpAppCatalog, mcpAppPanel } from "./lazy-views";
