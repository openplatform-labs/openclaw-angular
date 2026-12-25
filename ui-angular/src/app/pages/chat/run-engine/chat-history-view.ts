import {
  chatHistoryRequests,
  isChatHistoryLoading,
  type getChatHistoryLoadState,
} from "@ui/pages/chat/chat-history-state.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  isUiSelectedGlobalSessionKey,
  resolveUiSelectedSessionAgentId,
} from "@ui/lib/sessions/session-key.ts";
import { projectChatFields } from "../platform";

type ChatHistoryLoad = ReturnType<typeof getChatHistoryLoadState>;

export type ChatHistoryView = {
  readonly phase: ChatHistoryLoad["phase"];
  /** Waiting for a connection, for the pane to be shown, or for the gateway. */
  readonly loading: boolean;
  /** The load, or the failed load, is the first one of this conversation. */
  readonly startup: boolean;
  readonly message: string | null;
  readonly retryable: boolean;
};

const HISTORY_FIELDS = [
  "historyLoad",
  "acceptedHistory",
  "branchQuery",
  "branchDataScope",
] as const;

const HOST_FIELDS = [
  "client",
  "connected",
  "connectionEpoch",
  "hello",
  "sessionKey",
  "currentSessionId",
  "assistantAgentId",
  "agentsList",
  "agentsSelectedId",
  "chatLoading",
  "chatHistoryPagination",
  "chatBranches",
  "selectedChatSessionArchived",
  "sessionsResult",
  "sessionsResultAgentId",
  "sessionsLoading",
] as const satisfies readonly (keyof ChatPageHost)[];

/** Fields the page state already tracks are left alone. */
export function trackChatHistoryFields(host: ChatPageHost): void {
  projectChatFields(chatHistoryRequests(host), HISTORY_FIELDS);
  projectChatFields(host, HOST_FIELDS);
}

/**
 * getChatHistoryLoadState() without its side effects: that function also retires a load that
 * belongs to another conversation or connection, and a signal must not write while reading.
 */
export function readChatHistoryView(host: ChatPageHost): ChatHistoryView {
  const load = chatHistoryRequests(host).historyLoad;
  const phase = currentPhase(host, load);
  return {
    phase,
    loading: phase !== "idle" && isChatHistoryLoading(load),
    startup: phase !== "idle" && "startup" in load && load.startup,
    message: phase === "failed" && load.phase === "failed" ? load.message : null,
    retryable: phase === "failed" && load.phase === "failed" && load.retryable,
  };
}

export function sameChatHistoryView(left: ChatHistoryView, right: ChatHistoryView): boolean {
  return (
    left.phase === right.phase &&
    left.loading === right.loading &&
    left.startup === right.startup &&
    left.message === right.message &&
    left.retryable === right.retryable
  );
}

function currentPhase(host: ChatPageHost, load: ChatHistoryLoad): ChatHistoryLoad["phase"] {
  if (load.phase === "idle") {
    return "idle";
  }
  const agentId = isUiSelectedGlobalSessionKey(host, host.sessionKey)
    ? resolveUiSelectedSessionAgentId(host)
    : undefined;
  if (load.sessionKey !== host.sessionKey || load.requestAgentId !== agentId) {
    return "idle";
  }
  if (load.phase !== "in-flight") {
    return load.phase;
  }
  const connectionReplaced =
    !host.connected ||
    host.client !== load.client ||
    host.sessions !== load.sessions ||
    host.connectionEpoch !== load.connectionEpoch;
  return connectionReplaced ? "pending-connection" : "in-flight";
}
