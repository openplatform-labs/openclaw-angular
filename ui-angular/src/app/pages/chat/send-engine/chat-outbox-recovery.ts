import {
  computed,
  DestroyRef,
  effect,
  inject,
  InjectionToken,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { readOfflineStorageScope } from "@ui/app/boot-record.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatOutboxRecoveryEnglish } from "@ui/i18n/locales/en-chat-outbox-recovery.ts";
import type { DurableComposerRecoveryEntry } from "@ui/lib/chat/composer-draft-store.runtime.ts";
import {
  loadDurableComposerStore,
  loadExistingComposerStore,
} from "@ui/lib/chat/composer-draft-store.ts";
import type { discardChatOutboxRecovery } from "@ui/lib/chat/outbox-recovery-mutations.runtime.ts";
import {
  readChatOutboxRecovery,
  type ChatOutboxRecoveryEntry,
} from "@ui/lib/chat/outbox-recovery.ts";
import {
  storageTargetForGateway,
  storedChatOutboxScopeKey,
  subscribeStoredChatOutboxChanges,
} from "@ui/lib/chat/outbox-store.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { resolveStoredUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import type { RecoveryEntry, RecoveryHost } from "@ui/pages/chat/chat-outbox-recovery-contract.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";
import {
  recoveryChatName,
  recoveryDetails,
  recoveryRow,
  type ChatOutboxRecoveryRow,
} from "./chat-outbox-recovery-text";

export type { ChatOutboxRecoveryRow } from "./chat-outbox-recovery-text";
export type { RecoveryEntry, RecoveryHost } from "@ui/pages/chat/chat-outbox-recovery-contract.ts";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatOutboxRecoveryEnglish);

/** Storage used by the recovery panel, loaded on first use. */
export interface ChatOutboxRecoveryStores {
  loadMutations(): Promise<typeof import("@ui/lib/chat/outbox-recovery-mutations.runtime.ts")>;
  loadDrafts: typeof loadDurableComposerStore;
  /** Loads nothing when this browser never stored a durable draft. */
  loadExistingDrafts: typeof loadExistingComposerStore;
}

export const CHAT_OUTBOX_RECOVERY_STORES = new InjectionToken<ChatOutboxRecoveryStores>(
  "chat outbox recovery stores",
  {
    providedIn: "root",
    factory: () => ({
      loadMutations: () => import("@ui/lib/chat/outbox-recovery-mutations.runtime.ts"),
      loadDrafts: loadDurableComposerStore,
      loadExistingDrafts: loadExistingComposerStore,
    }),
  },
);

export interface ChatOutboxRecoveryInput {
  /** The pane state, or undefined while there is no chat to recover into. */
  host: () => RecoveryHost | undefined;
  /** Changes whenever the account, conversation or physical session changes. */
  identity: () => string;
  /** The saved input is now the open chat's stored draft or queue: restore the composer from it. */
  onRestored: () => void;
}

export interface ChatOutboxRecovery {
  readonly rows: Signal<readonly ChatOutboxRecoveryRow[]>;
  /** Localized warning, empty when there is none or while a change runs. */
  readonly error: Signal<string>;
  readonly busy: Signal<boolean>;
  readonly canRecover: Signal<boolean>;
  /** Asks for confirmation, then moves the saved input into the open chat. */
  restore(entry: RecoveryEntry): Promise<void>;
  /** Asks for confirmation, then deletes the saved copy. */
  discard(entry: RecoveryEntry): Promise<void>;
}

export function chatOutboxRecoveryIdentity(
  state: Pick<
    ChatPageHost,
    | "settings"
    | "connected"
    | "client"
    | "sessionKey"
    | "currentSessionId"
    | "agentsList"
    | "hello"
    | "assistantAgentId"
  >,
): string {
  return JSON.stringify([
    state.settings.gatewayUrl,
    state.connected && state.client?.recoveryScopeReady ? state.client.recoveryScope : null,
    storedChatOutboxScopeKey(resolveStoredUiConversationIdentity(state, state.sessionKey)),
    state.currentSessionId,
  ]);
}

type RecoveryOperation = "restore" | "discard";

/** Recovery for one host and identity; a change of either retires it with its pending work. */
class RecoveryScope {
  readonly entries = signal<readonly ChatOutboxRecoveryEntry[]>([]);
  readonly drafts = signal<readonly DurableComposerRecoveryEntry[]>([]);
  readonly failure = signal("");
  readonly busy = signal(false);
  private generation = 0;
  private refreshQueued = false;
  private active = false;

  constructor(
    readonly host: RecoveryHost | undefined,
    private readonly ownsInput: () => boolean,
    private readonly dialogs: DialogService,
    private readonly stores: ChatOutboxRecoveryStores,
    private readonly onRestored: () => void,
  ) {}

  readOwner(): { gatewayOwner: string; recoveryScope: string } | null {
    const host = this.host;
    const recoveryScope = host && readOfflineStorageScope(host);
    return host && !host.selectedChatSessionIncognito && recoveryScope
      ? {
          gatewayOwner: storageTargetForGateway(host.settings.gatewayUrl).gatewayOwner,
          recoveryScope,
        }
      : null;
  }

  start(): () => void {
    this.active = true;
    const host = this.host;
    const unsubscribe = subscribeStoredChatOutboxChanges(() => {
      if (this.refreshQueued) {
        return;
      }
      this.refreshQueued = true;
      queueMicrotask(() => {
        this.refreshQueued = false;
        void this.refresh();
      });
    });
    let messages = host?.chatMessages;
    const stopReceipts =
      host &&
      chatRunPresentation(host).subscribe(() => {
        if (messages === host.chatMessages) {
          return;
        }
        messages = host.chatMessages;
        if (hasDispatchedInput(this.entries())) {
          void this.refresh();
        }
      });
    void this.refresh();
    return () => {
      this.active = false;
      unsubscribe();
      stopReceipts?.();
    };
  }

  private isActive(): boolean {
    return this.active && untracked(this.ownsInput);
  }

  private captureOwner(owner: ReturnType<RecoveryScope["readOwner"]>): () => boolean {
    const host = this.host;
    const client = host?.client;
    const connectionEpoch = host?.connectionEpoch;
    const expected = JSON.stringify(owner);
    return () =>
      this.isActive() &&
      host?.client === client &&
      host?.connectionEpoch === connectionEpoch &&
      JSON.stringify(this.readOwner()) === expected;
  }

  async refresh(): Promise<void> {
    if (!this.isActive()) {
      return;
    }
    const request = ++this.generation;
    const host = this.host;
    const owner = this.readOwner();
    if (!host || !owner) {
      this.drafts.set([]);
      this.entries.set([]);
      this.failure.set("");
      return;
    }
    const ownsConnection = this.captureOwner(owner);
    const isCurrent = () => request === this.generation && ownsConnection();
    let recovery: ReturnType<typeof readChatOutboxRecovery> | null = null;
    let storageFailed = false;
    let pendingSources = 2;
    const settleSource = () => {
      pendingSources -= 1;
      // Keep an existing warning until every independent source has answered.
      if (isCurrent() && (storageFailed || pendingSources === 0)) {
        this.failure.set(
          storageFailed
            ? t("chat.outboxRecoveryStorageFailed")
            : recovery?.blocked
              ? t("chat.outboxRecoveryFull")
              : "",
        );
      }
    };
    try {
      recovery = readChatOutboxRecovery(host);
      this.entries.set(recovery.entries);
    } catch {
      storageFailed = true;
    }
    const preparingDrafts = (async () => {
      try {
        const store = await this.stores.loadExistingDrafts();
        const result = await store?.prepareDurableComposerRecovery(owner);
        if (!isCurrent()) {
          return;
        }
        if (result?.status === "storage-failed") {
          storageFailed = true;
        } else {
          this.drafts.set(result?.entries ?? []);
        }
      } catch {
        storageFailed = true;
      } finally {
        settleSource();
      }
    })();
    try {
      if (recovery && hasDispatchedInput(recovery.entries)) {
        const { retireDeliveredChatOutboxRecovery } = await this.stores.loadMutations();
        if (!isCurrent()) {
          return;
        }
        const result = retireDeliveredChatOutboxRecovery(host, recovery.entries);
        if (result !== "unchanged") {
          recovery = readChatOutboxRecovery(host);
        }
        storageFailed ||= result === "storage-failed";
        this.entries.set(recovery.entries);
      }
    } catch {
      storageFailed = true;
    } finally {
      settleSource();
    }
    await preparingDrafts;
  }

  async change(entry: RecoveryEntry, operation: RecoveryOperation): Promise<void> {
    const host = this.host;
    const owner = this.readOwner();
    if (!host || !owner || untracked(this.busy) || !this.isActive()) {
      return;
    }
    const restoring = operation === "restore";
    const sessionId = host.currentSessionId;
    const ownsConnection = this.captureOwner(owner);
    const isCurrent = () =>
      ownsConnection() &&
      (!restoring ||
        (host.currentSessionId === sessionId &&
          !host.chatMessage &&
          !host.chatGoalDraftMode &&
          !host.chatReplyTarget &&
          !host.chatAttachments.length &&
          !host.chatQueue.length));
    this.busy.set(true);
    this.failure.set("");
    let done = false;
    try {
      done = restoring
        ? await this.restoreEntry(entry, host, owner, isCurrent)
        : await this.discardEntry(entry, host, owner, isCurrent);
    } catch {
      if (this.active && (restoring || isCurrent())) {
        this.failure.set(t("chat.outboxRecoveryStorageFailed"));
      }
    } finally {
      this.busy.set(false);
    }
    if (!done || !this.isActive()) {
      return;
    }
    try {
      if (restoring) {
        this.onRestored();
      }
      await this.refresh();
    } catch {
      if (this.isActive()) {
        this.failure.set(t("chat.outboxRecoveryStorageFailed"));
      }
    }
  }

  private async discardEntry(
    entry: RecoveryEntry,
    host: RecoveryHost,
    owner: { gatewayOwner: string; recoveryScope: string },
    isCurrent: () => boolean,
  ): Promise<boolean> {
    const confirmed = await this.dialogs.confirm({
      title: t("chat.outboxRecoveryDeleteTitle"),
      message: t("chat.outboxRecoveryDeleteConfirm"),
      details: recoveryDetails(entry),
      confirmLabel: t("chat.outboxRecoveryDelete"),
      danger: true,
    });
    if (!confirmed || !isCurrent()) {
      return false;
    }
    let result: ReturnType<typeof discardChatOutboxRecovery>;
    if ("id" in entry) {
      const { discardChatOutboxRecovery: discard } = await this.stores.loadMutations();
      if (!isCurrent()) {
        return false;
      }
      result = discard(host, entry, isCurrent);
    } else {
      const store = await this.stores.loadDrafts();
      result = (await store.discardDurableComposerRecovery(owner, entry, isCurrent)).status;
    }
    if (!isCurrent()) {
      return false;
    }
    if (result === "discarded") {
      return true;
    }
    this.failure.set(
      t(
        result === "conflict"
          ? "chat.outboxRecoveryDeleteConflict"
          : "chat.outboxRecoveryStorageFailed",
      ),
    );
    return false;
  }

  private async restoreEntry(
    entry: RecoveryEntry,
    host: RecoveryHost,
    owner: { gatewayOwner: string; recoveryScope: string },
    isCurrent: () => boolean,
  ): Promise<boolean> {
    const conflict = () => {
      this.failure.set(t("chat.outboxRecoveryConflict"));
      return false;
    };
    const { captureChatOutboxRecoveryDestination, restoreChatOutboxRecovery } =
      await this.stores.loadMutations();
    if (!isCurrent()) {
      return conflict();
    }
    const scope = { sessionKey: host.sessionKey };
    const destination = captureChatOutboxRecoveryDestination(host, scope);
    if (!destination) {
      return conflict();
    }
    const durableScope = { ...owner, scopeKey: `chat:v3:${destination.storeSessionKey}` };
    const store = await this.stores.loadDrafts();
    const before = await store.readDurableComposerDraft(durableScope);
    if (before.status === "storage-failed") {
      this.failure.set(t("chat.outboxRecoveryStorageFailed"));
      return false;
    }
    if (before.status === "found" || !isCurrent()) {
      return conflict();
    }
    const confirmed = await this.dialogs.confirm({
      title: t("chat.outboxRecoveryReviewTitle"),
      message: t("chat.outboxRecoveryConfirm", {
        chat: recoveryChatName(host, destination.liveScope.sessionKey),
      }),
      details: recoveryDetails(entry),
      confirmLabel: t("chat.outboxRecoveryRestore"),
    });
    if (!confirmed || !isCurrent()) {
      return false;
    }
    const currentDraft = await store.readDurableComposerDraft(durableScope);
    if (!isCurrent() || JSON.stringify(currentDraft) !== JSON.stringify(before)) {
      return conflict();
    }
    const result =
      "id" in entry
        ? restoreChatOutboxRecovery(host, entry, destination, before.revision ?? 0)
        : (
            await store.restoreDurableComposerRecovery(
              durableScope,
              entry,
              before.revision ?? 0,
              before.writeId,
              () =>
                isCurrent() &&
                JSON.stringify(captureChatOutboxRecoveryDestination(host, scope)) ===
                  JSON.stringify(destination),
              destination.revision,
            )
          ).status;
    if (result === "restored" || result === "persisted") {
      return true;
    }
    this.failure.set(
      t(
        result === "destination-mismatch"
          ? "chat.outboxRecoveryDestinationMismatch"
          : result === "destination-unavailable"
            ? "chat.outboxRecoveryDestinationUnavailable"
            : result === "conflict"
              ? "chat.outboxRecoveryConflict"
              : "chat.outboxRecoveryStorageFailed",
      ),
    );
    return false;
  }
}

function hasDispatchedInput(entries: readonly ChatOutboxRecoveryEntry[]): boolean {
  return entries.some((entry) => entry.session.queue?.some((item) => item.sendRunId));
}

/**
 * Saved messages and drafts that lost their destination, for one pane. Call it in an injection
 * context; it stops with that context.
 */
export function createChatOutboxRecovery(input: ChatOutboxRecoveryInput): ChatOutboxRecovery {
  const dialogs = inject(DialogService);
  const stores = inject(CHAT_OUTBOX_RECOVERY_STORES);
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => (destroyed = true));
  const current = computed(() => ({ host: input.host(), identity: input.identity() }), {
    equal: (previous, next) => previous.host === next.host && previous.identity === next.identity,
  });
  const scope = computed(() => {
    const owner = current();
    return untracked(
      () =>
        new RecoveryScope(
          owner.host,
          () => !destroyed && current() === owner,
          dialogs,
          stores,
          input.onRestored,
        ),
    );
  });
  effect((onCleanup) => {
    const active = scope();
    onCleanup(untracked(() => active.start()));
  });
  return {
    rows: computed(() => {
      const { host, entries, drafts } = scope();
      return host ? [...entries(), ...drafts()].map((entry) => recoveryRow(entry, host)) : [];
    }),
    error: computed(() => (scope().busy() ? "" : scope().failure())),
    busy: computed(() => scope().busy()),
    canRecover: computed(() => scope().readOwner() !== null),
    restore: (entry) => untracked(scope).change(entry, "restore"),
    discard: (entry) => untracked(scope).change(entry, "discard"),
  };
}
