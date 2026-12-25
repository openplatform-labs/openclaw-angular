import { signal, untracked, type Signal } from "@angular/core";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import {
  updateHumanMentions,
  withoutMemberInvitations,
  type HumanMentionInput,
} from "@ui/lib/chat/human-mentions.ts";
import { composerInputHasFocus, readComposerEditor } from "@ui/lib/composer-input.ts";
import { clearCompositionEnd } from "@ui/lib/ime.ts";
import { handleChatAttachmentPaste } from "@ui/pages/chat/components/chat-attachments.ts";
import { adjustTextareaHeight } from "@ui/pages/chat/components/chat-composer-dom.ts";
import { normalizeChatComposerDraft } from "@ui/pages/chat/composer-draft.ts";
import type { ComposerEditorOptions } from "./composer-editor-options";
import type { ComposerMenuCause, ComposerMenus, ComposerProposal } from "./composer-menus";
import type { ComposerPrediction } from "./composer-prediction";
import type { ComposerSubmit } from "./composer-submit";

const CARET_KEYS = /^(?:Arrow|Home$|End$)/u;

export type TextRange = { readonly start: number; readonly end: number };
export type TextInputEvent = Pick<InputEvent, "inputType" | "data" | "isComposing">;

export interface ComposerTextInput {
  /** The text in the textarea, which is ahead of the draft during a composition. */
  readonly shown: Signal<string>;
  /** Call it after something else wrote into the textarea. */
  refresh(textarea: HTMLTextAreaElement): void;
  /** Saves a text. Without `mentions`, those that the edit left intact are kept. */
  commit(value: string, mentions?: readonly HumanMention[]): void;
  /** Replaces a part of the text as if it were typed, so that undo takes it back. */
  replace(textarea: HTMLTextAreaElement, edit: TextRange & { text: string }): boolean;

  beforeInput(textarea: HTMLTextAreaElement, event: InputEvent): void;
  input(textarea: HTMLTextAreaElement, event: TextInputEvent): void;
  select(textarea: HTMLTextAreaElement, cause: ComposerMenuCause): void;
  keyup(textarea: HTMLTextAreaElement, event: KeyboardEvent): void;
  compositionStart(textarea: HTMLTextAreaElement): void;
  compositionEnd(textarea: HTMLTextAreaElement): void;
  blur(textarea: HTMLTextAreaElement): void;
  paste(event: ClipboardEvent): void;
  /** Another textarea takes over. */
  reset(): void;
}

/** Types over a range, so that the browser can undo it. Setting the value would end its history. */
function replaceInTextarea(textarea: HTMLTextAreaElement, { start, end }: TextRange, text: string) {
  const { ownerDocument } = textarea;
  textarea.setSelectionRange(start, end);
  const typed =
    ownerDocument.activeElement === textarea &&
    (text
      ? ownerDocument.execCommand?.("insertText", false, text)
      : ownerDocument.execCommand?.("delete"));
  if (!typed) {
    textarea.setRangeText(text, start, end, "end");
    textarea.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: text ? "insertText" : "deleteContentBackward",
        data: text || null,
      }),
    );
  }
}

/**
 * Everything that changes the text of the composer. Port of the input half of
 * ui/src/pages/chat/components/chat-composer-frame.ts. It reads the textarea only: the editor with
 * the chips writes each of its edits there and sends the same events.
 */
export function createComposerTextInput(options: {
  editor: ComposerEditorOptions;
  menus: Signal<ComposerMenus | null>;
  proposal: Signal<ComposerProposal | null>;
  prediction: ComposerPrediction;
  submit: () => Pick<ComposerSubmit, "suppressReplay">;
}): ComposerTextInput {
  const { menus, proposal, prediction } = options;
  const { props, composer, goal, dictation } = options.editor;
  const { element } = composer;
  const shown = signal(untracked(composer.draft));
  /** Set by beforeinput. An input event without it was not made by the user. */
  let intended = false;
  let hint: HumanMentionInput | undefined;

  const canCompose = () => props().canCompose ?? props().canSend;

  const commit = (value: string, mentions?: readonly HumanMention[]) => {
    const same = composer.draft() === value;
    const current = composer.mentions();
    const kept = withoutMemberInvitations(
      mentions ?? (same ? current : undefined),
      props().mentionDirectory?.members,
    );
    // Without a change, the draft must not count as edited.
    composer.setDraft(value, same && kept === current ? undefined : kept);
  };

  const shareTyping = (textarea: HTMLTextAreaElement) => {
    const { value, selectionDirection, selectionStart, selectionEnd } = textarea;
    props().onTypingChange?.(
      Boolean(value.trim()),
      value,
      selectionDirection === "backward" ? selectionStart : selectionEnd,
    );
  };

  /** Takes over what is in the textarea. Port of `syncComposerValue`. */
  const sync = (textarea: HTMLTextAreaElement, cause: ComposerMenuCause = "typed") => {
    const { value } = textarea;
    prediction.dismiss();
    proposal()?.clearAccepted();
    adjustTextareaHeight(textarea, { nativeInput: true });
    const mentions = composer.mentions();
    const next = updateHumanMentions(composer.draft(), value, mentions, hint);
    hint = undefined;
    commit(value, mentions.length || next.length ? next : undefined);
    const goalMode = goal.activateDraft(value) || goal.mode() !== null;
    shown.set(textarea.value);
    menus()?.update(textarea, cause, goalMode);
    shareTyping(textarea);
  };

  const beforeInput = (textarea: HTMLTextAreaElement, event: InputEvent) => {
    prediction.dismiss();
    hint = {
      value: textarea.value,
      start: textarea.selectionStart,
      end: textarea.selectionEnd,
      inputType: event.inputType,
    };
    if (!element.composing() && !event.isComposing) {
      composer.noteEdit();
      intended = true;
      menus()?.beforeInput(event);
    }
  };

  const input = (textarea: HTMLTextAreaElement, event: TextInputEvent) => {
    const wasIntended = intended;
    intended = false;
    if (
      element.composing() ||
      event.isComposing ||
      options.submit().suppressReplay(textarea, event, wasIntended)
    ) {
      shown.set(textarea.value);
      return;
    }
    const { inputType, data } = event;
    if (inputType === "insertFromPaste" || inputType === "insertFromDrop") {
      menus()?.close({ mention: true });
    }
    sync(textarea, inputType === "insertText" && data?.includes("@") ? "typed-at" : "typed");
  };

  const select = (textarea: HTMLTextAreaElement, cause: ComposerMenuCause) => {
    if (
      composerInputHasFocus(textarea) &&
      textarea.value.trim() &&
      !element.composing() &&
      !textarea.readOnly
    ) {
      shareTyping(textarea);
    }
    menus()?.update(textarea, cause, goal.mode() !== null);
  };

  const run =
    <Args extends unknown[]>(action: (...args: Args) => void) =>
    (...args: Args): void =>
      untracked(() => action(...args));

  return {
    shown: shown.asReadonly(),
    refresh: run((textarea) => {
      if (!element.composing()) {
        shown.set(textarea.value);
      }
    }),
    commit: run(commit),
    replace: (textarea, { start, end, text }) =>
      untracked(() => {
        if (textarea.disabled || textarea.readOnly || element.composing()) {
          return false;
        }
        element.focus();
        const editor = readComposerEditor(textarea);
        if (editor) {
          editor.replace(text, start, end);
        } else {
          replaceInTextarea(textarea, { start, end }, text);
        }
        return true;
      }),

    beforeInput: run(beforeInput),
    input: run(input),
    select: run(select),
    keyup: run((textarea, event) => {
      clearCompositionEnd(event);
      menus()?.keyup(event);
      if (CARET_KEYS.test(event.key)) {
        select(textarea, "caret-key");
      }
    }),

    compositionStart: run((textarea) => {
      textarea.setAttribute("data-composing", "");
      prediction.dismiss();
      menus()?.close({ mention: true, emoji: true });
      composer.noteEdit();
    }),
    compositionEnd: run((textarea) => {
      textarea.removeAttribute("data-composing");
      sync(textarea);
    }),
    blur: run((textarea) => {
      textarea.removeAttribute("data-composing");
      menus()?.close({ emoji: true });
      if (!dictation?.snapshot().locksComposer) {
        const draft = normalizeChatComposerDraft(textarea.value);
        element.write(draft);
        commit(draft);
        shown.set(textarea.value);
      }
      props().onTypingChange?.(false);
    }),

    paste: run((event) => {
      if (canCompose()) {
        handleChatAttachmentPaste(
          event,
          {
            ...composer.controller.attachmentControls(),
            suggestionComposer: props().suggestionComposer,
            getDraft: () => composer.draft(),
            draft: composer.draft(),
          },
          { imagesOnly: goal.mode()?.action === "edit" },
        );
      }
    }),
    reset() {
      intended = false;
      hint = undefined;
    },
  };
}
