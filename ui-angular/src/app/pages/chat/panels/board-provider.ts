import { computed, DestroyRef, inject, untracked } from "@angular/core";
import { BOARD_WIDGET_PUT_CANVAS_DOC } from "@openclaw/gateway-protocol/server-capabilities";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import {
  hasOperatorApprovalsAccess,
  hasOperatorReadAccess,
  hasOperatorSelfReadAccess,
} from "@ui/app/operator-access.ts";
import {
  acquireBoardProviderForSession,
  boardProviderCacheKey,
  boardProviderForSession,
  createNullBoardProvider,
  type BoardProvider,
  type BoardProviderLease,
} from "@ui/lib/board/provider.ts";
import type { BoardSnapshot } from "@ui/lib/board/types.ts";
import {
  isGatewayCapabilityAdvertised,
  isGatewayMethodAdvertised,
} from "@ui/lib/gateway-methods.ts";
import { readSessionMethodScopeAccess } from "@ui/lib/session-method-access.ts";
import { cacheChatBoardSnapshotAfterHydration } from "@ui/pages/chat/chat-board-snapshot.ts";
import { readChatSessionSnapshot } from "@ui/pages/chat/session-message-cache.ts";
import { isSidebarSlotVisible } from "@ui/pages/chat/sidebar-layout.ts";
import type { PaneConversation } from "../../../chat/contracts";
import type { PanelScope } from "./panel-scope";

type BoardGateway = PanelScope["context"]["gateway"]["snapshot"];

export const canReadBoard = (gateway: BoardGateway) =>
  hasOperatorSelfReadAccess(gateway.hello?.auth ?? null) &&
  isGatewayMethodAdvertised(gateway, "board.get") !== false;

/**
 * The board of the conversation. All panes with the same conversation share one connection to it,
 * which stays open until the last pane lets go.
 */
export function createBoardProvider(scope: PanelScope, conversation: () => PaneConversation) {
  const { core, context, host, inputs, gateway } = scope;
  let lease: (BoardProviderLease & { readonly cacheKey: string }) | undefined;
  let placeholder: { readonly cacheKey: string; readonly provider: BoardProvider } | undefined;
  let destroyed = false;

  const release = () => {
    lease?.release();
    lease = undefined;
  };
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    release();
  });

  const access = computed(() => {
    const snapshot = gateway();
    const auth = snapshot.hello?.auth ?? null;
    const canMutate =
      !auth?.scopes ||
      readSessionMethodScopeAccess(auth, {
        method: "board.update",
        requiredScope: "operator.sessions.write",
        session: scope.selectedRow(),
      }).allowed;
    return {
      canMutate,
      canGrant: hasOperatorApprovalsAccess(auth),
      canPinWidgets:
        canMutate && isGatewayCapabilityAdvertised(snapshot, BOARD_WIDGET_PUT_CANVAS_DOC) === true,
      canPinMcpApps:
        canMutate &&
        hasOperatorReadAccess(auth) &&
        isGatewayMethodAdvertised(snapshot, "board.widget.appView") === true &&
        isGatewayMethodAdvertised(snapshot, "board.widget.put") === true,
    };
  });

  /** While a reply is being restored, a board that nobody asked for waits. */
  const deferRefresh = computed(
    () =>
      core.sessionDetailsDeferred() &&
      inputs.routeFace() !== "dashboard" &&
      !inputs.dashboardExpanded() &&
      !isSidebarSlotVisible(host.sidebarLayout, "dashboard"),
  );

  const acquire = (
    session: PaneConversation,
    snapshot: BoardGateway & { client: NonNullable<BoardGateway["client"]> },
    { canPinWidgets, canPinMcpApps, canMutate, canGrant }: ReturnType<typeof access>,
    defer: boolean,
  ): BoardProvider => {
    const owner = gatewayPresentationScope(context.gateway);
    const cacheKey = JSON.stringify([owner.key, boardProviderCacheKey(session)]);
    const connected = snapshot.phase === "connected";
    if (lease?.cacheKey === cacheKey) {
      lease.update(
        snapshot.client,
        connected,
        { canPinWidgets, canPinMcpApps, canMutate, canGrant },
        defer,
      );
      return lease.provider;
    }
    release();
    let active = true;
    const next = acquireBoardProviderForSession(
      session,
      snapshot.client,
      connected,
      canPinWidgets,
      canPinMcpApps,
      canMutate,
      canGrant,
      owner,
      (board, receivedAtMs) =>
        cacheChatBoardSnapshotAfterHydration(
          host,
          session,
          board,
          receivedAtMs,
          () => active && gatewayPresentationScope(context.gateway) === owner,
        ),
      defer,
    );
    lease = {
      ...next,
      cacheKey,
      release: () => {
        active = false;
        next.release();
      },
    };
    const cached = readChatSessionSnapshot(host.chatMessagesBySession, host, session)?.board;
    if (cached) {
      lease.restoreSnapshot(cached.snapshot, cached.receivedAtMs);
    }
    return lease.provider;
  };

  /** Without a connection: the board that another pane still holds, or an empty one. */
  const fallback = (session: PaneConversation, available: boolean): BoardProvider => {
    const shared = boardProviderForSession(session, available);
    if (shared) {
      return shared;
    }
    const cacheKey = boardProviderCacheKey(session);
    if (placeholder?.cacheKey !== cacheKey) {
      placeholder = { cacheKey, provider: createNullBoardProvider(session.sessionKey) };
    }
    return placeholder.provider;
  };

  /**
   * Taking and updating the lease here, and not in an effect, keeps the provider in step with a
   * session that changed in the same call. Both do nothing when nothing changed.
   */
  const current = computed(
    () => {
      const replacement = inputs.boardProvider();
      const session = conversation();
      const snapshot = gateway();
      const permissions = access();
      const defer = deferRefresh();
      return untracked(() => {
        if (replacement) {
          release();
          return { provider: replacement, ready: true };
        }
        const available = canReadBoard(snapshot);
        const { client } = snapshot;
        if (!destroyed && client && available) {
          return {
            provider: acquire(session, { ...snapshot, client }, permissions, defer),
            ready: true,
          };
        }
        release();
        return { provider: fallback(session, available), ready: false };
      });
    },
    // The permissions of the same provider may have changed.
    { equal: () => false },
  );

  return {
    current,
    restoreSnapshot(snapshot: BoardSnapshot, receivedAtMs: number): void {
      untracked(current);
      lease?.restoreSnapshot(snapshot, receivedAtMs);
    },
  };
}

export type BoardProviderState = ReturnType<typeof createBoardProvider>;
