import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createSidebarFullMessageLoader } from "@ui/pages/chat/chat-pane-sidebar-layout.ts";
import type { Mock } from "vitest";
import { createOlderHistory } from "../../run-engine/older-history";
import { createTestChatPane, nativeHistoryMessage } from "./chat-pane";

export { nativeHistoryMessage } from "./chat-pane";

/** Substitute for ui/src/pages/chat/chat-pane-history.test-support.ts, without its transcript. */
export function createNativeShowEarlierPane(request: Mock, firstSeq = 3) {
  // SAFETY: the history functions only call request().
  const client = { request } as unknown as GatewayBrowserClient;
  const { pane, state } = createTestChatPane({ client });
  state.chatMessages = [firstSeq, firstSeq + 1].map((seq) => nativeHistoryMessage(seq));
  state.chatHistoryPagination = {
    hasMore: true,
    nextOffset: 2,
    olderCursor: "older-2",
    totalMessages: firstSeq + 1,
  };
  const older = TestBed.runInInjectionContext(() =>
    createOlderHistory({ paneId: "test", host: state }),
  );
  return { pane: { ...pane, loadOlderMessages: () => older.load() }, state };
}

export function nativeHistorySeq(message: unknown): number | undefined {
  const seq = (message as { __openclaw?: { seq?: unknown } })["__openclaw"]?.seq;
  return typeof seq === "number" ? seq : undefined;
}

/** The pane passes the loader of its current state to the thread on every render. */
export function createRefreshChatPane(client: GatewayBrowserClient) {
  const { pane: base, state } = createTestChatPane({ client });
  const { gateway } = base.context;
  const pane: { chatProps?: { loadFullAssistantMessage: unknown }; render(): void } = {
    render() {
      pane.chatProps = { loadFullAssistantMessage: createSidebarFullMessageLoader(state, gateway) };
    },
  };
  return { pane, state, context: base.context };
}
