import type { McpAppIdentity } from "@openclaw-src/shared/mcp-app-extensions.ts";
import type { ChatDetailPanelContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";

export type HostedAppTab = {
  readonly id: "mcp-app";
  readonly label: string;
  readonly identity: McpAppIdentity | undefined;
};

/** An MCP app in the detail panel is a tab of the side panel. Closing the tab closes the panel. */
export function hostedAppTab(content: ChatDetailPanelContent | null): HostedAppTab | null {
  return content?.kind === "mcp-app-preview"
    ? { id: "mcp-app", label: content.title, identity: content.appIdentity }
    : null;
}
