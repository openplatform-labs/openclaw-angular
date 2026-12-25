import type { ChatWorkContext } from "@openclaw/gateway-protocol/chat-work-context";
import type { RouteId } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";

/** What the frame of the panel tells its content, whose code loads later. */
export type AssistantPanelContentInputs = {
  /** The panel is open, and the content may load its conversation. */
  readonly active: boolean;
  readonly destination: "home" | "custodian" | "session";
  readonly sessionKey: string;
  readonly agentId: string;
  /** What the plugin that opened the session says about it. */
  readonly sessionContext: (ChatWorkContext & { focusComposer?: boolean }) | undefined;
  readonly context: ApplicationContext | undefined;
  readonly pageRouteId: RouteId;
  readonly pageSessionKey: string;
  readonly pageAgentId: string;
  readonly store: CustodianSessionStore | undefined;
  /** Hands the store of the custodian to the frame, which does not load it itself. */
  readonly onStore: (store: CustodianSessionStore) => void;
  readonly onClose: () => void;
};
