/** Tests of ui/src modules, which specs import to run them against the substitutes. */
declare module "@ui/pages/chat/*.test.ts";

/** Fixtures of those tests. They have no generated declarations. */
declare module "@ui/components/sidebar-snapshot.test-support.ts" {
  import type { SidebarSnapshotModel } from "@ui/components/sidebar-snapshot-model.ts";
  export const sidebarSnapshot: SidebarSnapshotModel;
}

declare module "@ui/pages/chat/chat-thread-fixtures.test-support.ts" {
  export function untimedMessage<C, M extends object>(
    role: string,
    content: C,
    metadata: M,
  ): { role: string; content: C; __openclaw: M };
}

declare module "@ui/pages/chat/session-snapshot.test-support.ts" {
  import type { ChatSessionSnapshot } from "@ui/pages/chat/session-message-cache.ts";
  import type { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
  export function writeSnapshotFixture(
    store: SessionSnapshotStore,
    key: string,
    snapshot: ChatSessionSnapshot,
  ): void;
}

declare module "@ui/pages/chat/session-snapshot-store.test-support.ts" {
  import type {
    ChatMessageCache,
    ChatSessionSnapshot,
  } from "@ui/pages/chat/session-message-cache.ts";
  import type { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
  export const snapshotHost: {
    settings: { gatewayUrl: string };
    client: { recoveryScope: string; recoveryScopeReady: boolean };
    assistantAgentId: string;
    agentsList: null;
    hello: null;
  };
  export const sessionKey: string;
  export function key(sessionKey: string): string;
  export function rawKey(cacheKey: string): string;
  export function snapshot(message?: unknown, sessionId?: string): ChatSessionSnapshot;
  export function readSnapshot(cacheKey?: string): Promise<ChatSessionSnapshot | null>;
  export function cacheSnapshot(
    memory: ChatMessageCache,
    cacheKey: string,
    value?: ChatSessionSnapshot,
  ): void;
  export function persist(
    store: SessionSnapshotStore,
    cacheKey: string,
    value: ChatSessionSnapshot,
  ): Promise<void>;
  export function useSessionSnapshotStoreFixture(): {
    connected: Set<SessionSnapshotStore>;
    makeStore(memory?: ChatMessageCache, connect?: boolean): SessionSnapshotStore;
  };
}

declare module "@ui/pages/chat/route-resolution.test-support.ts" {
  import type { Mock } from "vitest";
  import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
  import type { ApplicationContext } from "@ui/app/context.ts";
  export const sessionRouteUuid: string;
  export const sessionRouteKey: string;
  export function createSessionRouteRow(overrides?: Partial<GatewaySessionRow>): GatewaySessionRow;
  export function sessionRouteListResult(sessions: GatewaySessionRow[]): SessionsListResult;
  export function createSessionRouteContext(): {
    context: ApplicationContext;
    request: Mock<(method: string, params: unknown) => Promise<unknown>>;
  };
}
