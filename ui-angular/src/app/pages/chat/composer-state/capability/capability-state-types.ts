import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { SessionsListResult } from "@ui/api/types.ts";
import type { ChatModelSettingsHost } from "@ui/pages/chat/chat-session.ts";
import type { hasDirectSessionRun } from "@ui/pages/chat/run-lifecycle.ts";

/** The part of the chat page state that the capability menu needs. */
export type ComposerCapabilityState = ChatModelSettingsHost &
  Parameters<typeof hasDirectSessionRun>[0] & {
    client: GatewayBrowserClient | null;
    connectionEpoch: number;
    basePath: string;
    sessionsResult: SessionsListResult | null;
  };
