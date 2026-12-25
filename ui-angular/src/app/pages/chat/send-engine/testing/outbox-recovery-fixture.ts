import { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { loadDurableComposerStore } from "@ui/lib/chat/composer-draft-store.ts";
import type {
  ChatOutboxRecoveryStores,
  RecoveryEntry,
  RecoveryHost,
} from "../chat-outbox-recovery";

type DraftStore = Awaited<ReturnType<typeof loadDurableComposerStore>>;
type SavedDraft = Extract<RecoveryEntry, { writeId: string }>;

/*
 * Test support only, also for the gallery: a chat whose account is known and saved drafts that need
 * no browser storage.
 */

export function recoveryHost(changes: Partial<RecoveryHost> = {}): RecoveryHost {
  const client = new GatewayBrowserClient({ url: "ws://test.invalid" });
  for (const [name, value] of Object.entries({
    recoveryScope: "test-recovery-scope",
    recoveryScopeReady: true,
  })) {
    Object.defineProperty(client, name, { configurable: true, get: () => value });
  }
  return {
    settings: { gatewayUrl: "ws://recovery-view.test" },
    connected: true,
    client,
    agentsList: { defaultId: "main", mainKey: "main", scope: "per-sender" },
    sessionKey: "agent:main:main",
    currentSessionId: "current-session",
    connectionEpoch: 1,
    chatMessage: "",
    chatAttachments: [],
    chatQueue: [],
    chatMessages: [],
    ...changes,
  };
}

export function savedDraft(text: string, changes: Partial<SavedDraft> = {}): SavedDraft {
  return {
    owner: { gatewayOwner: "gateway", recoveryScope: "test-recovery-scope" },
    scopeKey: "agent:main:main\u0000agent:main",
    revision: 1,
    writeId: `write-${text.length}`,
    updatedAt: Date.UTC(2026, 8, 4, 9, 30),
    text,
    attachmentNames: [],
    ...changes,
  };
}

/** Stores that hold these drafts, or fail to be read without them. */
export function recoveryStores(
  drafts: readonly SavedDraft[] | undefined,
  mutations: Partial<DraftStore> = {},
): ChatOutboxRecoveryStores {
  const store: Partial<DraftStore> = {
    prepareDurableComposerRecovery: async () =>
      drafts ? { status: "ready", entries: [...drafts] } : { status: "storage-failed" },
    readDurableComposerDraft: async () => ({ status: "not-found", revision: 0 }),
    discardDurableComposerRecovery: async () => ({ status: "discarded" }),
    ...mutations,
  };
  const load = async () => store as DraftStore;
  return {
    loadDrafts: load,
    loadExistingDrafts: load,
    loadMutations: () => import("@ui/lib/chat/outbox-recovery-mutations.runtime.ts"),
  };
}
