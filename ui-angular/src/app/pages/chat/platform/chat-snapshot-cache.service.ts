import { DestroyRef, inject, Injectable } from "@angular/core";
import { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
import {
  observeChatCache,
  readChatSessionSnapshot,
  resolveChatSnapshotKey,
  type ChatMessageCache,
  type ChatSessionSnapshot,
} from "./session-message-cache";

export type ChatSnapshotHost = Parameters<typeof resolveChatSnapshotKey>[0];
export type ChatSnapshotTarget = Parameters<typeof resolveChatSnapshotKey>[1];

/**
 * The chat page's in-memory transcripts and their IndexedDB copy. Provide it on the page
 * component: its lifetime is one mounted chat page, and it writes pending snapshots when that
 * page is destroyed. ui/src handles deletion, account changes and other tabs by invalidating
 * every connected store.
 */
@Injectable()
export class ChatSnapshotCache {
  readonly messages: ChatMessageCache = new Map();
  readonly store = new SessionSnapshotStore(this.messages);

  constructor() {
    this.store.connect();
    observeChatCache(this.messages, this.store);
    inject(DestroyRef).onDestroy(() => this.store.disconnect());
  }

  /** What can be painted now: the in-memory transcript, else a snapshot already read ahead. */
  readReady(host: ChatSnapshotHost, target: ChatSnapshotTarget): ChatSessionSnapshot | null {
    return (
      readChatSessionSnapshot(this.messages, host, target) ??
      this.store.readReady(resolveChatSnapshotKey(host, target)) ??
      null
    );
  }

  /**
   * The stored snapshot, or null for a cold load. Null as well when the read fails, or when the
   * host changed account or the session was invalidated during the read.
   */
  async read(
    host: ChatSnapshotHost,
    target: ChatSnapshotTarget,
  ): Promise<ChatSessionSnapshot | null> {
    const key = resolveChatSnapshotKey(host, target);
    const scope = this.store.captureReadScope(key);
    try {
      const snapshot = await this.store.read(key);
      return scope.isCurrent() && resolveChatSnapshotKey(host, target) === key ? snapshot : null;
    } catch {
      return null;
    } finally {
      scope.dispose();
    }
  }

  /** Reads a session ahead of its opening. */
  async warm(host: ChatSnapshotHost, target: ChatSnapshotTarget): Promise<void> {
    await this.store.warm(resolveChatSnapshotKey(host, target));
  }
}
