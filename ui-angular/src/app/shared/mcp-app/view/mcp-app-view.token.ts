import { InjectionToken } from "@angular/core";
import { lazyComponent, type LazyComponent } from "../../content-views/lazy-component";
import type { McpAppView } from "./mcp-app-view";
import { loadMcpAppViewOwner } from "./mcp-app-view-owner";

async function loadMcpAppView(): Promise<typeof McpAppView> {
  const [view] = await Promise.all([import("./mcp-app-view"), loadMcpAppViewOwner()]);
  return view.McpAppView;
}

export type LazyMcpAppViewSource = LazyComponent<McpAppView> & {
  /** Rejects when no app can be shown. Wait for it before you ask the gateway to start one. */
  preload(this: void): Promise<void>;
};

/** `<mcp-app-view>`, a running MCP app. Its inputs are those of McpAppView. */
export const MCP_APP_VIEW = new InjectionToken<LazyMcpAppViewSource>("McpAppView", {
  providedIn: "root",
  factory: () => ({
    ...lazyComponent(loadMcpAppView),
    preload: async () => void (await loadMcpAppView()),
  }),
});
