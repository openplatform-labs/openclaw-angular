import { McpAppView } from "./mcp-app-view";
import { SourceMcpAppView } from "./views.component";

/** The same as lazy-report.ts, for the view of an app. */
export function then(resolve: (module: object) => void): void {
  resolve({
    get McpAppView() {
      McpAppView({});
      return SourceMcpAppView;
    },
  });
}
