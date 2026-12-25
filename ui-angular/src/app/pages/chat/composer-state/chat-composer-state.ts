import {
  computed,
  DestroyRef,
  DOCUMENT,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type {
  ChatAttachment,
  ChatGoalDraftMode,
  ChatReplyTarget,
  HumanMention,
} from "@ui/lib/chat/chat-types.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { storeChatComposerMemoryFallback } from "@ui/pages/chat/chat-composer-memory-fallback.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import type { ChatComposerPersistResult } from "@ui/pages/chat/composer-persistence-state.ts";
import {
  chatDraftForPersistence,
  type ChatInputHistoryKeyInput,
} from "@ui/pages/chat/input-history.ts";
import { ChatComposerController } from "./chat-composer-controller";
import { ComposerElement } from "./composer-element";

const NO_MENTIONS: readonly HumanMention[] = [];

export interface ChatComposerState {
  /** The committed text. Every edit must reach it through setDraft. */
  readonly draft: Signal<string>;
  readonly mentions: Signal<readonly HumanMention[]>;
  readonly attachments: Signal<readonly ChatAttachment[]>;
  /** Files still being read or uploaded. Sending waits for them. */
  readonly pendingAttachmentReads: Signal<number>;
  /** Changes with each progress step or failure of those reads. */
  readonly attachmentReadRevision: Signal<number>;
  readonly replyTarget: Signal<ChatReplyTarget | null>;
  readonly goalMode: Signal<ChatGoalDraftMode | null>;
  /** The stored draft of the current session has been looked up. False again after a switch. */
  readonly restored: Signal<boolean>;
  /** An older prompt is being fetched for the arrow key. Sending waits for it. */
  readonly recalling: Signal<boolean>;
  /** Grows with every edit, so a slow result can tell that the user went on. */
  readonly editRevision: Signal<number>;
  readonly element: ComposerElement;
  /** For the attachment, handoff and history functions of ui/src. */
  readonly controller: ChatComposerController;

  /**
   * Loads the stored draft and starts saving. Call it once the page state has its session and
   * connection. `adopt` runs in between, for attachments and drafts handed over by another page.
   */
  start(adopt?: () => void): void;
  /** Another pane takes over the draft. Saves it first. */
  pause(): void;
  resume(restore?: boolean): void;

  /** Without `mentions`, those that the edit left intact are kept. */
  setDraft(text: string, mentions?: readonly HumanMention[]): void;
  setReply(target: ChatReplyTarget | null): void;
  setGoalMode(mode: ChatGoalDraftMode | null): void;
  setAttachments(attachments: ChatAttachment[]): void;
  /** Invalidates pending recalls without changing the text. */
  noteEdit(): void;
  /** Shows this text instead of the draft while it is not null, such as a running dictation. */
  presentText(read: () => string | null): () => void;
  /**
   * Handles the up and down arrows. Call it after the open menus had their turn. True means that
   * the key was used and its default action was prevented.
   */
  historyKey(event: KeyboardEvent): boolean;
  /** Takes over text that the textarea holds and the draft does not. */
  commitLiveDraft(): void;
  persistNow(): void;
  /** Saves the draft before the page leaves its session, in memory if the storage is full. */
  flushForRouteSwitch(): ChatComposerPersistResult;
}

/**
 * Signal view of one page state's composer. Create it once per state, in an injection context,
 * after createChatComposerHandlers and createChatSendHandlers were assigned. Destroying the
 * context saves the draft and releases the state.
 */
export function createChatComposerState(state: ChatPageHost): ChatComposerState {
  const destroyRef = inject(DestroyRef);
  const document = inject(DOCUMENT);
  const element = new ComposerElement();
  const revision = signal(0);
  const editRevision = signal(0);
  const pendingRecall = signal<number | null>(null);
  const restored = signal(false);
  const presented = signal<(() => string | null) | null>(null);
  let started = false;
  let observedRestore: Promise<void> | undefined;

  const observeRestore = () => {
    const { restoring } = controller.persistence;
    if (!started || restoring === observedRestore) {
      return;
    }
    observedRestore = restoring;
    restored.set(false);
    const settle = () => {
      if (observedRestore === restoring) {
        restored.set(true);
      }
    };
    void restoring.then(settle, settle);
  };
  const changed = () => {
    revision.update((value) => value + 1);
    observeRestore();
  };
  const controller = new ChatComposerController(changed);
  const releaseDraft = controller.draftSource.subscribe(changed);
  untracked(() => controller.attach(state));

  const project = <T>(read: () => T): Signal<T> =>
    computed(() => {
      revision();
      return untracked(read);
    });
  const draft = project(() => state.chatMessage);
  const noteEdit = () => editRevision.update((value) => value + 1);

  const setDraft = (text: string, mentions?: readonly HumanMention[]) => {
    if (state.chatMessage === text && (mentions === undefined || mentions === state.chatMentions)) {
      return;
    }
    noteEdit();
    state.handleChatDraftChange(
      text,
      mentions ?? (state.chatMessage === text ? state.chatMentions : undefined),
    );
  };
  const commitLiveDraft = () => {
    const { value } = element;
    if (value !== undefined) {
      setDraft(value);
    }
  };

  const recall = (key: "ArrowUp" | "ArrowDown") => {
    element.write(state.chatMessage);
    element.restoreHistoryCaret(key);
  };

  const historyKey = (event: KeyboardEvent): boolean => {
    const { key, target } = event;
    if (
      (key !== "ArrowUp" && key !== "ArrowDown") ||
      !(target instanceof HTMLTextAreaElement) ||
      target !== element.textarea ||
      target.readOnly ||
      state.chatGoalDraftMode ||
      element.composing() ||
      isComposingKeyboardEvent(event)
    ) {
      return false;
    }
    const selection: ChatInputHistoryKeyInput = {
      key,
      selectionStart: target.selectionStart,
      selectionEnd: target.selectionEnd,
    };
    if (key === "ArrowDown") {
      pendingRecall.set(null);
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      if (key === "ArrowDown") {
        void state.handleChatInputHistoryKey({ ...selection, modified: true });
      }
      return false;
    }
    commitLiveDraft();
    const handled = state.handleChatInputHistoryKey(selection);
    if (!handled) {
      return false;
    }
    noteEdit();
    event.preventDefault();
    if (handled instanceof Promise) {
      const revision = editRevision();
      pendingRecall.set(revision);
      void handled.then((recalled) => {
        if (pendingRecall() === revision) {
          pendingRecall.set(null);
        }
        if (recalled && editRevision() === revision) {
          recall(key);
        }
      });
    } else {
      recall(key);
    }
    return true;
  };

  // The draft can change without the user typing: a restore, a send, a recalled prompt.
  effect(() => {
    const textarea = element.current();
    const text = presented()?.() ?? draft();
    if (textarea && !untracked(element.composing)) {
      untracked(() => element.write(text));
    }
  });

  const releaseVisibility = listen(document, "visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      commitLiveDraft();
      controller.publish();
    }
  });
  destroyRef.onDestroy(() => {
    releaseVisibility();
    releaseDraft();
    controller.dispose();
  });

  return {
    draft,
    mentions: project(() => state.chatMentions ?? NO_MENTIONS),
    attachments: project(() => state.chatAttachments),
    pendingAttachmentReads: project(() => controller.attachmentReads.pendingReads),
    attachmentReadRevision: project(() => controller.attachmentReads.revision),
    replyTarget: project(() => state.chatReplyTarget ?? null),
    goalMode: project(() => state.chatGoalDraftMode ?? null),
    restored: restored.asReadonly(),
    recalling: computed(() => pendingRecall() === editRevision()),
    editRevision: editRevision.asReadonly(),
    element,
    controller,

    start(adopt) {
      controller.persistence.restore({ preserveCurrent: true });
      adopt?.();
      controller.persistence.start();
      started = true;
      changed();
    },
    pause: () => controller.persistence.stop(),
    resume(restore = false) {
      if (restore) {
        controller.persistence.restore();
      }
      controller.persistence.start();
      changed();
    },

    setDraft,
    setReply(target) {
      state.chatReplyTarget = target;
      controller.publish();
    },
    setGoalMode: (mode) => controller.setGoalDraftMode(mode),
    setAttachments: (attachments) =>
      controller.attachmentControls().onAttachmentsChange(attachments),
    noteEdit,
    presentText(read) {
      presented.set(read);
      return () => presented.update((current) => (current === read ? null : current));
    },
    historyKey: (event) => untracked(() => historyKey(event)),
    commitLiveDraft,
    persistNow: () => controller.persistence.persistNow(),
    flushForRouteSwitch() {
      const { persistence } = controller;
      const result = persistence.persistForRouteSwitchResult();
      const scope = result.status === "storage-failed" && persistence.scopeForRouteSwitch();
      if (scope) {
        const kept = chatDraftForPersistence(state);
        storeChatComposerMemoryFallback(state, scope, {
          message: kept.chatMessage,
          mentions: kept.chatMentions,
          goalMode: state.chatGoalDraftMode,
          replyTarget: state.chatReplyTarget,
          attachments: state.chatAttachments,
          draftRetry: result,
        });
      }
      return result;
    },
  };
}
