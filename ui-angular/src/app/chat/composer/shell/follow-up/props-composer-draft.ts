import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { ComposerElement } from "../../../../pages/chat/composer-state";
import type { ComposerEditorDraft, ComposerEditorOptions } from "../../editor";

export interface PropsComposerDraft extends ComposerEditorDraft {
  /** Shows this text instead of the draft while it is not null, such as a running dictation. */
  presentText(read: () => string | null): void;
}

/**
 * The draft of a composer whose text belongs to somebody else, who gives it with the props and takes
 * every change through `onDraftChange`. Such a draft has no history and no reply.
 */
export function createPropsComposerDraft(props: Signal<ChatComposerProps>): PropsComposerDraft {
  const element = new ComposerElement();
  const draft = computed(() => props().getDraft?.() ?? props().draft);
  const mentions = computed(() => props().getMentions?.() ?? props().mentions ?? []);
  const presented = signal<(() => string | null) | null>(null);

  effect(() => {
    const text = presented()?.() ?? draft();
    // While an input method composes, the field is ahead of the draft.
    if (element.current() && !element.composing()) {
      untracked(() => element.write(text));
    }
  });

  return {
    draft,
    mentions,
    attachments: computed(() => props().getAttachments?.() ?? props().attachments ?? []),
    pendingAttachmentReads: computed(
      () => props().getPendingAttachmentReads?.() ?? props().pendingAttachmentReads ?? 0,
    ),
    replyTarget: computed(() => props().replyTarget ?? null),
    recalling: signal(false),
    element,
    controller: { attachmentControls: () => untracked(props) },
    setDraft(text, next) {
      const { onDraftChange } = untracked(props);
      if (next !== undefined || text !== untracked(draft)) {
        onDraftChange(text, next);
      }
    },
    noteEdit: () => undefined,
    historyKey: () => false,
    presentText: (read) => presented.set(read),
  };
}

/** For a session that does not exist yet, which can have no goal. */
export const NO_GOAL_MODE: ComposerEditorOptions["goal"] = {
  mode: signal(null),
  submitting: signal(false),
  activateDraft: () => false,
  restoreCommand: () => false,
  cancel: () => undefined,
  submit: () => Promise.resolve(),
};
