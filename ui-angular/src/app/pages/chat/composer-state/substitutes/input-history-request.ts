import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { t } from "@ui/i18n/index.ts";
import { resolveChatAgentId } from "@ui/pages/chat/chat-agent-id.ts";
import { captureOlderHistoryWindow } from "@ui/pages/chat/chat-history-request.ts";
import { canRecallChatInput } from "@ui/pages/chat/chat-history-state.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import {
  handleChatInputHistoryKey,
  recallPrefixEnd,
  type ChatInputRecall,
} from "@ui/pages/chat/input-history.ts";

export type RecallPage = ReturnType<typeof captureOlderHistoryWindow>;
type OlderPrompts = typeof import("@ui/pages/chat/input-history-older.ts");

let loading: Promise<OlderPrompts> | undefined;

/** A failed import is forgotten, so the next key press tries again. */
function olderPrompts(): Promise<OlderPrompts> {
  return (loading ??= import("@ui/pages/chat/input-history-older.ts").catch((error: unknown) => {
    loading = undefined;
    throw error;
  }));
}

/** Substitute for ui/src/pages/chat/input-history-request.ts, which loads through solid-js. */
export function createInputHistoryNavigation(
  state: ChatPageHost,
  gateway: ApplicationGateway,
): ChatPageHost["handleChatInputHistoryKey"] {
  const pages = new WeakMap<ChatInputRecall, RecallPage>();
  let clearError: (() => void) | undefined;
  const error = (message?: string) => {
    clearError?.();
    clearError = message ? state.setRecoverableChatError(message) : undefined;
  };
  const read = (round: ChatInputRecall, index: number) => {
    // A handoff can keep the draft before the receiving pane has its transcript. Only the round's
    // own session may read; the captured window checks that again when the read completes.
    if (round.sessionId !== state.currentSessionId) {
      return null;
    }
    let page = pages.get(round);
    if (!page?.isCurrent(true)) {
      page = captureOlderHistoryWindow(state);
      pages.set(round, page);
    }
    if (index >= round.items.length && !page.selector && recallPrefixEnd(state, round) <= 0) {
      return null;
    }
    const { chatMessage } = state;
    const agentId = resolveChatAgentId(state);
    const controller = new AbortController();
    const current = () =>
      !controller.signal.aborted &&
      state.chatInputRecall === round &&
      round.pending?.controller === controller &&
      state.chatMessage === chatMessage &&
      canRecallChatInput(state, "continue") &&
      page.ownsChat() &&
      resolveChatAgentId(state) === agentId;
    const result = (async () => {
      try {
        const { readInput } = await olderPrompts();
        return (
          current() &&
          (await readInput(state, gateway, round, index, page, controller.signal, current, error))
        );
      } catch {
        if (current()) {
          error(t("lazyView.staleSubtitle"));
        }
        return false;
      } finally {
        if (round.pending?.controller === controller) {
          round.pending = undefined;
        }
      }
    })();
    round.pending = {
      controller,
      result,
      current: () => current() && (index < round.items.length || page.isCurrent(true)),
    };
    return result;
  };
  return (input) =>
    handleChatInputHistoryKey(state, input, read, canRecallChatInput(state, "start"));
}
