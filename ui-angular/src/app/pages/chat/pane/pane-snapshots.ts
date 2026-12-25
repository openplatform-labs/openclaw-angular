import { untracked } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { isSessionRunStateActive } from "@ui/lib/session-run-state.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { mergeStoredChatSessionSnapshot } from "@ui/pages/chat/chat-board-snapshot.ts";
import {
  chatHistoryRequests,
  type InitialChatSnapshotHydration,
} from "@ui/pages/chat/chat-history-state.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { applySessionMessagePayload } from "@ui/pages/chat/session-message-apply.ts";
import type { PrefetchedChatHistory } from "@ui/pages/chat/session-prefetch-history.ts";
import { snapshotStoreGeneration } from "@ui/pages/chat/session-snapshot-invalidation-events.ts";
import type { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
import { projectChatFields } from "../platform";
import {
  applyChatCacheSnapshot,
  cacheChatSessionSnapshot,
  readChatHistoryCursor,
  readChatSessionSnapshot,
  resolveChatSnapshotKey,
  type ChatSessionSnapshot,
} from "../platform/session-message-cache";
import type { PaneState } from "./pane-state";

type SnapshotTasks = {
  alive: () => boolean;
  /** A cached or stored transcript is on screen now. */
  applied(snapshot: ChatSessionSnapshot): void;
  restoreBoard(board: NonNullable<ChatSessionSnapshot["board"]>): void;
};

/**
 * Reads the stored transcript of a session that is not in memory. The gateway stays authoritative:
 * nothing is painted once it has answered. Runs while the page state is still being created, so
 * `tasks` may only be called back.
 */
export function hydrateStoredSnapshot(options: {
  context: ApplicationContext;
  host: ChatPageHost;
  store: SessionSnapshotStore | undefined;
  sessionKey: string;
  ownsSnapshot: PaneState["ownsSnapshot"];
  tasks: SnapshotTasks;
}): void {
  const { context, host, store, sessionKey, ownsSnapshot, tasks } = options;
  if (!store) {
    return;
  }
  const target = { sessionKey };
  const cache = host.chatMessagesBySession;
  const cacheKey = resolveChatSnapshotKey(host, target);
  const generation = snapshotStoreGeneration;
  const requests = chatHistoryRequests(host);
  const isCurrent = () =>
    requests.initialSnapshotHydration === hydration &&
    generation === snapshotStoreGeneration &&
    tasks.alive() &&
    ownsSnapshot(target) &&
    areUiSessionKeysEquivalent(host.sessionKey, sessionKey) &&
    resolveChatSnapshotKey(host, target) === cacheKey;
  const adopt = (stored: ChatSessionSnapshot | null) =>
    untracked(() => {
      if (!isCurrent()) {
        return;
      }
      const cached = mergeStoredChatSessionSnapshot(cache, host, target, stored);
      if (!requests.acceptedHistory && cached) {
        applyChatCacheSnapshot(host, cached);
        cacheChatSessionSnapshot(cache, host, target, { ...cached, messages: host.chatMessages });
        tasks.applied(cached);
      }
      const { board = stored?.board } = readChatSessionSnapshot(cache, host, target) ?? {};
      if (isCurrent() && board) {
        tasks.restoreBoard(board);
      }
    });
  const hydration: InitialChatSnapshotHydration = projectChatFields(
    {
      titlePending: true,
      sessionKey,
      connected: context.gateway.snapshot.phase === "connected",
      promise: Promise.resolve(),
    },
    ["titlePending"],
  );
  requests.initialSnapshotHydration = hydration;
  const ready = store.readReady(cacheKey);
  if (ready) {
    adopt(ready);
  }
  hydration.promise = (ready ? Promise.resolve() : store.read(cacheKey).then(adopt))
    // A store that cannot be read only means that the gateway has to answer first.
    .catch(() => undefined)
    .finally(() => {
      hydration.titlePending = false;
      if (requests.initialSnapshotHydration === hydration) {
        delete requests.initialSnapshotHydration;
      }
    });
}

/**
 * Paints a preload that was still loading when this pane opened. The opening read stays
 * authoritative, so the pane keeps the cursor that read was sent with.
 */
export function adoptPrefetchedHistory(
  state: Pick<PaneState, "host" | "alive" | "ownsSnapshot">,
  history: PrefetchedChatHistory,
  requestedCursor: string | undefined,
  applied: () => void,
): void {
  const { host, alive, ownsSnapshot } = state;
  if (
    !alive() ||
    chatHistoryRequests(host).acceptedHistory ||
    !ownsSnapshot({ sessionKey: host.sessionKey }) ||
    readChatHistoryCursor(host) !== requestedCursor
  ) {
    return;
  }
  if (history.kind === "delta") {
    const runActive = isSessionRunStateActive(history.sessionInfo);
    for (const payload of history.messages) {
      applySessionMessagePayload(host, payload, runActive, { kind: "history-delta" });
    }
    return;
  }
  // A page can be shorter than the saved copy, which only the opening read may reconcile.
  if (host.chatMessages.length === 0) {
    applyChatCacheSnapshot(host, { ...history.snapshot, deltaCursor: undefined });
    applied();
  }
}
