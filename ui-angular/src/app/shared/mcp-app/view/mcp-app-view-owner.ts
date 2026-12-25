import { InjectionToken } from "@angular/core";
import type { createMcpAppView } from "@ui/components/mcp-app-view-owner.ts";

export type CreateMcpAppView = typeof createMcpAppView;

let loaded: CreateMcpAppView | undefined;

/**
 * Loads what runs an app: the frame, the bridge and the two MCP packages under them. It is the only
 * import of them, so when their code cannot be loaded it fails here, before an app is started.
 */
export async function loadMcpAppViewOwner(): Promise<void> {
  loaded ??= (await import("@ui/components/mcp-app-view-owner.ts")).createMcpAppView;
}

export const MCP_APP_VIEW_OWNER = new InjectionToken<CreateMcpAppView>("McpAppViewOwner", {
  providedIn: "root",
  factory: () => {
    if (!loaded) {
      throw new Error("Load the view of an MCP app with MCP_APP_VIEW.");
    }
    return loaded;
  },
});
