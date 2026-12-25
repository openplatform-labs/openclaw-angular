import { createGatewayControlUiReloadOptions } from "@ui/app/gateway-control-ui-reload.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { cancelChatInputRecall, handleChatDraftChange } from "@ui/pages/chat/input-history.ts";
import { createInputHistoryNavigation } from "./substitutes/input-history-request";

export type ChatComposerHandlers = Pick<
  ChatPageHost,
  "handleChatDraftChange" | "handleChatInputHistoryKey" | "resetChatInputHistoryNavigation"
> &
  Required<Pick<ChatPageHost, "captureComposerRecoveryReload">>;

/**
 * The draft methods of a chat page state, bound to it. Assign them before the composer state is
 * created: it wraps the first two so that each edit is saved and published.
 */
export function createChatComposerHandlers(
  state: ChatPageHost,
  gateway: ApplicationGateway,
): ChatComposerHandlers {
  return {
    handleChatDraftChange: (next, mentions) => handleChatDraftChange(state, next, mentions),
    handleChatInputHistoryKey: createInputHistoryNavigation(state, gateway),
    resetChatInputHistoryNavigation: () => cancelChatInputRecall(state),
    captureComposerRecoveryReload: () => {
      const options = createGatewayControlUiReloadOptions(gateway);
      return () => retryStaleChunkReloadWhenReachable({ timeoutMs: 0, ...options });
    },
  };
}
