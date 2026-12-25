import { registerControlUiReloadGuard } from "@ui/app/document-reload-guard.ts";
import { t } from "@ui/i18n/index.ts";
import type { ChatGoalDraftMode, HumanMention } from "@ui/lib/chat/chat-types.ts";
import { createComposerDraftSource } from "@ui/lib/chat/composer-draft-changes.ts";
import { parseStoredChatOutboxScope } from "@ui/lib/chat/outbox-store.ts";
import { resolveStoredUiConversationIdentity } from "@ui/lib/sessions/session-key.ts";
import { showToast } from "@ui/lib/toast.ts";
import { loadPrivateDraftReview } from "@ui/pages/chat/chat-outbox-reload-recovery.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { snapshotChatAttachments } from "@ui/pages/chat/chat-send-composer.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { resolveChatAttachmentLimits } from "@ui/pages/chat/components/chat-attachment-admission.ts";
import { ChatAttachmentReadLifecycle } from "@ui/pages/chat/components/chat-attachment-reads.ts";
import { draftMetadata, markChatComposerEdit } from "@ui/pages/chat/composer-draft-storage.ts";
import { goalEditDrafts } from "@ui/pages/chat/composer-draft.ts";
import {
  captureChatComposerOwner,
  isChatComposerOwnerCurrent,
  isIncognitoComposerScope,
} from "@ui/pages/chat/composer-persistence-state.ts";
import { ChatComposerPersistence } from "@ui/pages/chat/composer-persistence.ts";
import { activeChatInputRecall, chatDraftForPersistence } from "@ui/pages/chat/input-history.ts";
import {
  activeQueuedMessageEdit,
  subscribeQueuedMessageEdit,
} from "@ui/pages/chat/queued-message-edit.ts";

const NO_MENTIONS: readonly HumanMention[] = [];

type AttachmentDestination = {
  state: ChatPageHost;
  reads: ChatAttachmentReadLifecycle;
  readSignal: AbortSignal;
  callbacks: {
    getAttachments: () => ChatPageHost["chatAttachments"];
    getPendingAttachmentReads: () => number;
    onPendingReadsChange: (delta: 1 | -1) => void;
    onAttachmentsChange: (next: ChatPageHost["chatAttachments"]) => void;
  };
};

/**
 * The composer half of createChatState in ui/src/pages/chat/chat-state-controller.ts: draft
 * storage, attachment reads, goal drafts, the private draft review and the reload guard. The
 * page state keeps the data. `onStateChange` runs after every change that a view may show.
 */
export class ChatComposerController {
  readonly persistence: ChatComposerPersistence;
  /** For ui/src code that takes a ComposerDraftSource. */
  readonly draftSource: ReturnType<typeof createComposerDraftSource>;

  #state: ChatPageHost | undefined;
  #reads = new ChatAttachmentReadLifecycle(() => this.#attachmentsChanged());
  #destination: AttachmentDestination | undefined;
  #publishedDraft: ReturnType<typeof this.draftSource.read> | undefined;
  #publishedReads: ChatAttachmentReadLifecycle | undefined;
  #review: { controller: AbortController; isCurrent: () => boolean } | undefined;
  #releases: (() => void)[] = [];
  #disposed = false;
  readonly #onStateChange: () => void;

  constructor(onStateChange: () => void = () => {}) {
    this.#onStateChange = onStateChange;
    this.draftSource = createComposerDraftSource(() => ({
      draft: this.#state?.chatMessage ?? "",
      mentions: this.#state?.chatMentions ?? NO_MENTIONS,
      attachments: this.#state?.chatAttachments ?? [],
      pendingAttachmentReads: this.#reads.pendingReads,
      attachmentReadRevision: this.#reads.revision,
      goalDraftMode: this.#state?.chatGoalDraftMode,
    }));
    this.persistence = new ChatComposerPersistence(
      () => this.#state,
      () => {
        if (!this.#disposed && this.#state) {
          this.#publishDraft();
          this.#onStateChange();
        }
      },
    );
  }

  get attachmentReads(): ChatAttachmentReadLifecycle {
    return this.#reads;
  }

  /**
   * Joins the page state, whose handlers must already be set. Attach each state once. The caller
   * then restores and starts the persistence.
   */
  attach(state: ChatPageHost): void {
    if (this.#disposed) {
      throw new Error("The chat composer was disposed.");
    }
    if (this.#state === state) {
      throw new Error("The chat composer already holds this page state.");
    }
    if (this.#state) {
      this.#review?.controller.abort();
      this.#reads.abortReads();
      this.persistence.stop();
      this.#release();
    }
    this.#state = state;
    state.composerDraftChanged = () => {
      if (this.#state === state && !this.#disposed) {
        this.publish();
      }
    };
    this.#publishDraft();
    state.canRestoreComposer = () => this.#state === state && this.persistence.active;

    this.#releases.push(
      chatRunPresentation(state).subscribeNonText(() => this.publish()),
      subscribeQueuedMessageEdit(state, () => this.#onStateChange()),
      registerControlUiReloadGuard(
        () => this.#state !== state || (!state.chatQueuedEdit && !this.#privateDraftSource(state)),
        () => this.#explainBlockedReload(state),
      ),
    );

    const commitDraft = state.handleChatDraftChange;
    state.handleChatDraftChange = (next, mentions) => {
      commitDraft(next, mentions);
      this.persistence.schedule();
      this.#publishDraft();
    };
    const navigateHistory = state.handleChatInputHistoryKey;
    state.handleChatInputHistoryKey = (input) => {
      const handled = navigateHistory(input);
      if (handled instanceof Promise) {
        void handled.then((recalled) => {
          if (recalled) {
            this.#publishDraft();
          }
        });
        return handled;
      }
      if (handled) {
        this.#publishDraft();
      }
      return handled;
    };
  }

  dispose(): void {
    if (this.#disposed) {
      return;
    }
    this.#disposed = true;
    this.#reads.abortReads();
    this.persistence.stop();
    this.#review?.controller.abort();
    this.#release();
    this.#state = undefined;
    this.#destination = undefined;
  }

  /** Saves and publishes what other code changed on the page state. */
  publish(): void {
    this.#abortStaleReview();
    this.persistence.persistChangedState();
    const draft = this.draftSource.read();
    const published = this.#publishedDraft;
    if (
      !published ||
      this.#reads !== this.#publishedReads ||
      draft.draft !== published.draft ||
      draft.mentions !== published.mentions ||
      draft.attachments !== published.attachments ||
      draft.pendingAttachmentReads !== published.pendingAttachmentReads ||
      draft.attachmentReadRevision !== published.attachmentReadRevision ||
      draft.goalDraftMode !== published.goalDraftMode
    ) {
      this.#publishDraft();
    }
    this.#onStateChange();
  }

  /** Leaving an edit brings back the draft, mentions, history position and files it replaced. */
  setGoalDraftMode(mode: ChatGoalDraftMode | null): void {
    const state = this.#state;
    if (!state) {
      return;
    }
    const current = state.chatGoalDraftMode;
    if (mode?.action === "edit") {
      const recall = activeChatInputRecall(state);
      const edit = recall ? { ...mode, previousDraft: recall.draft } : mode;
      goalEditDrafts.set(edit, {
        ...mode.previousDraft,
        chatAttachments: snapshotChatAttachments(state.chatAttachments),
        ...(recall ? { chatInputRecall: { ...recall, pending: undefined } } : {}),
      });
      state.chatGoalDraftMode = edit;
      state.chatMentions = NO_MENTIONS;
      state.chatInputRecall = undefined;
    } else {
      state.chatGoalDraftMode = mode;
      if (current?.action === "edit") {
        const snapshot = goalEditDrafts.get(current);
        const draft = snapshot ?? current.previousDraft;
        state.chatMessage = draft.chatMessage;
        state.chatMentions = draft.chatMentions;
        state.chatInputRecall = snapshot?.chatInputRecall;
        if (snapshot) {
          const originalIds = new Set(snapshot.chatAttachments.map(({ id }) => id));
          state.chatAttachments = [
            ...snapshot.chatAttachments,
            ...state.chatAttachments.filter(({ id }) => !originalIds.has(id)),
          ];
          goalEditDrafts.delete(current);
        }
      }
    }
    this.persistence.schedule();
    this.#publishDraft();
  }

  /** Hands running file reads to another pane. This one continues with none. */
  takeAttachmentReads(): ChatAttachmentReadLifecycle {
    const reads = this.#reads;
    this.#reads = new ChatAttachmentReadLifecycle(() => this.#attachmentsChanged());
    return reads;
  }

  adoptAttachmentReads(reads: ChatAttachmentReadLifecycle): void {
    this.#reads.abortReads();
    this.#reads = reads;
    reads.retarget(this.attachmentControls(), () => this.#attachmentsChanged());
  }

  /** What the attachment functions of ui/src take. Read it again for each use. */
  attachmentControls() {
    const state = this.#state;
    if (!state) {
      throw new Error("The chat composer has no page state.");
    }
    const reads = this.#reads;
    const readSignal = reads.readSignal;
    if (
      this.#destination?.state !== state ||
      this.#destination.reads !== reads ||
      this.#destination.readSignal !== readSignal
    ) {
      this.#destination = this.#captureDestination(state, reads, readSignal);
    }
    return {
      uploadConfig: state.uploadConfig,
      attachmentReads: reads,
      attachments: state.chatAttachments,
      attachmentLimits: resolveChatAttachmentLimits(state.hello?.policy),
      ...this.#destination.callbacks,
      pendingAttachmentReads: reads.pendingReads,
      readSignal,
    };
  }

  /** Offers the private draft that blocks a reload for review. Does nothing without one. */
  async reviewPrivateDraft(): Promise<void> {
    const state = this.#state;
    if (state) {
      await this.#reviewPrivateDraft(state);
    }
  }

  #captureDestination(
    state: ChatPageHost,
    reads: ChatAttachmentReadLifecycle,
    readSignal: AbortSignal,
  ): AttachmentDestination {
    return {
      state,
      reads,
      readSignal,
      callbacks: {
        getAttachments: () => state.chatAttachments,
        getPendingAttachmentReads: () => reads.pendingReads,
        onPendingReadsChange: (delta) => {
          if (delta === 1 && readSignal === reads.readSignal) {
            markChatComposerEdit(state);
          }
          reads.updatePending(readSignal, delta);
        },
        onAttachmentsChange: (next) => {
          state.chatAttachments = next;
          this.#attachmentsChanged();
        },
      },
    };
  }

  #attachmentsChanged(): void {
    if (!this.#disposed) {
      this.publish();
    }
  }

  #publishDraft(): void {
    this.#abortStaleReview();
    this.#publishedDraft = this.draftSource.read();
    this.#publishedReads = this.#reads;
    this.draftSource.publish();
  }

  #abortStaleReview(): void {
    if (this.#review && !this.#review.isCurrent()) {
      this.#review.controller.abort();
    }
  }

  #release(): void {
    for (const release of this.#releases.splice(0).toReversed()) {
      release();
    }
  }

  /** True for the draft on screen, or the hidden draft of another private session. */
  #privateDraftSource(state: ChatPageHost, draft = chatDraftForPersistence(state)) {
    if (
      isIncognitoComposerScope(
        state,
        resolveStoredUiConversationIdentity(state, state.sessionKey),
      ) &&
      (draft.chatMessage ||
        state.chatAttachments.length ||
        state.chatGoalDraftMode ||
        state.chatReplyTarget ||
        draft.chatMentions?.length ||
        this.#reads.pendingReads)
    ) {
      return true;
    }
    return Object.entries(state.chatComposerFallbackByScope).find(([key, fallback]) => {
      const scope = parseStoredChatOutboxScope(key);
      return (
        (fallback.incognito || (scope && isIncognitoComposerScope(state, scope))) &&
        Boolean(
          fallback.message ||
          fallback.attachments.length ||
          fallback.goalMode ||
          fallback.replyTarget ||
          fallback.mentions?.length,
        )
      );
    });
  }

  #explainBlockedReload(state: ChatPageHost): void {
    const edit = state.chatQueuedEdit;
    if (!edit && this.#privateDraftSource(state)) {
      this.#offerReview(state, "chat.privateDraftReload.blocked");
      return;
    }
    const { client } = state;
    showToast({
      severity: "error",
      actionPrimary: true,
      message: t("chat.queue.reloadBlocked"),
      actionLabel: state.reviewQueuedMessageEdit ? t("chat.queue.reviewEdit") : undefined,
      onAction: () => {
        if (
          this.#state === state &&
          state.client === client &&
          edit &&
          activeQueuedMessageEdit(state) === edit
        ) {
          state.reviewQueuedMessageEdit?.();
        }
      },
    });
  }

  #offerReview(
    state: ChatPageHost,
    message: "chat.privateDraftReload.blocked" | "chat.privateDraftReload.changed",
  ): void {
    showToast({
      severity: "error",
      actionPrimary: true,
      message: t(message),
      actionLabel: t("chat.privateDraftReload.review"),
      onAction: () => void this.#reviewPrivateDraft(state),
    });
  }

  async #reviewPrivateDraft(state: ChatPageHost): Promise<void> {
    if (this.#state !== state || this.#review) {
      return;
    }
    const draft = chatDraftForPersistence(state);
    const source = this.#privateDraftSource(state, draft);
    if (!source) {
      return;
    }
    const owner = captureChatComposerOwner(state);
    const fallback = source === true ? undefined : source;
    const { sessionKey, connectionEpoch, chatGoalDraftMode, chatReplyTarget } = state;
    const hasGoal = Boolean(fallback ? fallback[1].goalMode : chatGoalDraftMode);
    const chatMessage = fallback?.[1].message ?? draft.chatMessage;
    const mentionsMetadata = draftMetadata(draft.chatMentions);
    const attachments = [...(fallback?.[1].attachments ?? state.chatAttachments)];
    const reads = this.#reads;
    const pendingReads = fallback ? 0 : reads.pendingReads;
    const retryReload = state.captureComposerRecoveryReload?.();
    const sameSession = () =>
      this.#state === state && state.client === owner.client && state.sessionKey === sessionKey;
    const controller = new AbortController();
    const { signal } = controller;
    const isCurrent = () => {
      const current = chatDraftForPersistence(state);
      return (
        !signal.aborted &&
        sameSession() &&
        isChatComposerOwnerCurrent(state, owner) &&
        state.connectionEpoch === connectionEpoch &&
        (fallback
          ? state.chatComposerFallbackByScope[fallback[0]] === fallback[1]
          : current.chatMessage === chatMessage &&
            draftMetadata(current.chatMentions) === mentionsMetadata &&
            state.chatGoalDraftMode === chatGoalDraftMode &&
            state.chatReplyTarget === chatReplyTarget &&
            this.#reads === reads &&
            reads.pendingReads === pendingReads &&
            state.chatAttachments.length === attachments.length &&
            attachments.every((attachment, index) => state.chatAttachments[index] === attachment))
      );
    };
    const review = { controller, isCurrent };
    this.#review = review;
    try {
      const { recoverPrivateDraft } = await loadPrivateDraftReview();
      await recoverPrivateDraft(
        state,
        fallback,
        reads,
        { text: chatMessage, attachments, hasGoal, pendingReads, isCurrent, signal },
        () => this.publish(),
        retryReload,
      );
    } catch {
      if (isCurrent()) {
        showToast({ severity: "error", message: t("chat.privateDraftReload.unavailable") });
      }
    } finally {
      if (this.#review === review) {
        this.#review = undefined;
      }
      if (!isCurrent() && sameSession() && this.#privateDraftSource(state)) {
        this.#offerReview(state, "chat.privateDraftReload.changed");
      }
    }
  }
}
