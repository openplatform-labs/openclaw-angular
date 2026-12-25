import { InjectionToken } from "@angular/core";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";

export type McpAppViews = {
  /**
   * The apps that can open a file. It shows nothing when there are none. Inputs, as those of
   * McpAppCatalog in ui/src: `surface` ("file"), `sessionKey`, `agentId`, `filePath`.
   */
  readonly catalog: LazyComponent<unknown>;
  /** A started app. Inputs, as those of McpAppPanel in ui/src: `launch`, `observeRetirement`. */
  readonly panel: LazyComponent<unknown>;
};

/** The MCP apps in the detail panel. Without it no apps are offered, and an app says that it failed. */
export const MCP_APP_VIEWS = new InjectionToken<McpAppViews>("McpAppViews");
