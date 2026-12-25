import type { ChatItem } from "@ui/lib/chat/chat-types.ts";
import type { TranscriptProps } from "../../transcript/engine";

export type NoticeItem = Extract<ChatItem, { kind: "notice" }>;
export type DividerItem = Extract<ChatItem, { kind: "divider" }>;

/** What a notice needs from the pane, so that the person can act on it. */
export type ChatNoticeRecovery = Partial<
  Pick<
    TranscriptProps,
    | "sessionKey"
    | "currentAgentId"
    | "fullMessageAgentId"
    | "failureActionsRunId"
    | "failureRetirement"
    | "onFocusComposer"
    | "runActive"
    | "onRetryRun"
    | "retryTimer"
    | "onChooseRunFailureModel"
    | "providerFailureContinue"
    | "onStartNewSession"
    | "runFailureModelsAction"
    | "onRefreshRunFailure"
    | "readUsageLimitDetails"
    | "onRefresh"
    | "connected"
    | "onDismissPendingInput"
  >
>;
