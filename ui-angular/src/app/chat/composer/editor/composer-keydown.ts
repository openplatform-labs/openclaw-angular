import type { Signal } from "@angular/core";
import { normalizeChatSendShortcut, type ChatSendShortcut } from "@ui/app/settings.ts";
import { keepMobileReturnNative } from "@ui/lib/browser-platform.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { steerableQueuedMessage } from "@ui/pages/chat/chat-queue.ts";
import type { ComposerEditorOptions } from "./composer-editor-options";
import type { ComposerMenus, ComposerProposal } from "./composer-menus";
import type { ComposerPrediction } from "./composer-prediction";
import type { ComposerSubmit } from "./composer-submit";

export function matchesSendShortcut(event: KeyboardEvent, shortcut: ChatSendShortcut): boolean {
  return (
    event.key === "Enter" &&
    !event.shiftKey &&
    (shortcut === "enter" || event.metaKey || event.ctrlKey)
  );
}

const isPlainTab = ({ key, shiftKey, ctrlKey, metaKey, altKey }: KeyboardEvent) =>
  key === "Tab" && !shiftKey && !ctrlKey && !metaKey && !altKey;

export interface ComposerKeys {
  /** What a key does in the textarea. The order of the checks decides who gets it first. */
  handle(event: KeyboardEvent): void;
  /** Stops the run or a planned retry. False when Escape means something else now. */
  stopFromEscape(): boolean;
  /** Escape closes something of the composer. */
  ownsEscape(): boolean;
}

/** Port of ui/src/pages/chat/components/chat-composer-keydown.ts. */
export function createComposerKeys(options: {
  editor: ComposerEditorOptions;
  menus: Signal<ComposerMenus | null>;
  proposal: Signal<ComposerProposal | null>;
  prediction: ComposerPrediction;
  submit: ComposerSubmit;
  acceptPrediction: (textarea: HTMLTextAreaElement) => void;
}): ComposerKeys {
  const { menus, proposal, prediction, submit } = options;
  const { props, composer, goal, dictation } = options.editor;

  const ownsEscape = () => menus()?.ownsEscape() === true || dictation?.snapshot().active === true;
  const stopFromEscape = () => {
    const stop = submit.stop();
    if (!stop || ownsEscape() || composer.replyTarget()) {
      return false;
    }
    stop();
    return true;
  };

  const goalKeydown = (
    event: KeyboardEvent,
    textarea: HTMLTextAreaElement,
    shortcut: ChatSendShortcut,
  ) => {
    const { value } = textarea;
    if ((event.key === "Backspace" || event.key === "Delete") && !value && goal.restoreCommand()) {
      event.preventDefault();
      menus()?.update(textarea, "typed", false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      goal.cancel();
    } else if (matchesSendShortcut(event, shortcut) && submit.canSubmit(value)) {
      event.preventDefault();
      submit.submit(value, event);
    }
  };

  /** An empty composer sends nothing, but the key can hurry up the next queued message. */
  const sendEmpty = (event: KeyboardEvent, value: string) => {
    const { connected, canSend, submitDisabledReason, onQueueSteer } = props();
    const { displayQueue, queue, pausedQueueIds } = props();
    const next =
      submit.abortable() && connected && canSend && !submitDisabledReason && onQueueSteer
        ? steerableQueuedMessage(displayQueue ?? queue, pausedQueueIds)
        : undefined;
    if (next || submit.canSubmit(value)) {
      event.preventDefault();
    }
    if (next) {
      onQueueSteer?.(next.id);
    }
  };

  const send = (event: KeyboardEvent, value: string) => {
    if (event.repeat || menus()?.inserting() || composer.recalling()) {
      event.preventDefault();
      return;
    }
    if (!value.trim() && !composer.attachments().length) {
      sendEmpty(event, value);
      return;
    }
    if (!submit.canSubmit(value)) {
      if (props().submitPending) {
        event.preventDefault();
        submit.queue(value);
      }
      return;
    }
    event.preventDefault();
    const modified = (event.metaKey || event.ctrlKey) && !event.altKey;
    submit.submit(value, event, modified ? submit.alternateFollowUpMode() : undefined);
  };

  const handle = (event: KeyboardEvent) => {
    const { target: textarea } = event;
    // On a phone, Enter starts a new line and the button sends.
    if (!(textarea instanceof HTMLTextAreaElement) || keepMobileReturnNative(event)) {
      return;
    }
    if (composer.element.composing() || isComposingKeyboardEvent(event)) {
      return;
    }
    if (menus()?.inlineKeydown(event)) {
      return;
    }
    const shortcut = normalizeChatSendShortcut(props().sendShortcut);
    if (goal.mode()) {
      goalKeydown(event, textarea, shortcut);
      return;
    }
    if (props().connected && menus()?.commandKeydown(event)) {
      return;
    }
    const offer = proposal();
    if (offer?.open()) {
      if (isPlainTab(event) && offer.accept(textarea)) {
        event.preventDefault();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        offer.dismiss();
        return;
      }
    }
    if (prediction.text() && !textarea.value) {
      if (isPlainTab(event)) {
        event.preventDefault();
        options.acceptPrediction(textarea);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        prediction.dismiss();
        return;
      }
    }
    if (composer.historyKey(event)) {
      return;
    }
    if (event.key === "Escape" && stopFromEscape()) {
      event.preventDefault();
      return;
    }
    if (matchesSendShortcut(event, shortcut)) {
      send(event, textarea.value);
    }
  };

  return { handle, stopFromEscape, ownsEscape };
}

/** The keys of the field that edits a queued message. */
export function handleQueueEditKeydown(
  event: KeyboardEvent,
  edit: { onCancel: () => void; onEditSubmit?: () => void } | undefined,
  sendShortcut: ChatSendShortcut = "enter",
): void {
  if (keepMobileReturnNative(event) || isComposingKeyboardEvent(event)) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    edit?.onCancel();
  } else if (matchesSendShortcut(event, sendShortcut)) {
    event.preventDefault();
    edit?.onEditSubmit?.();
  }
}
