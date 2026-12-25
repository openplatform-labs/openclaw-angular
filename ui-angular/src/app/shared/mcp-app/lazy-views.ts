import { lazyComponent } from "../content-views/lazy-component";

/** `<openclaw-mcp-app-catalog>`, with the inputs of McpAppCatalog, for places that load it late. */
export const mcpAppCatalog = lazyComponent(() =>
  import("./catalog/mcp-app-catalog").then((module) => module.McpAppCatalog),
);

/** `<openclaw-mcp-app-panel>`, with the inputs of McpAppPanel: `launch` and `observeRetirement`. */
export const mcpAppPanel = lazyComponent(() =>
  import("./panel/mcp-app-panel").then((module) => module.McpAppPanel),
);
